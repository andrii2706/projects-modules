import 'reflect-metadata';
import { mkdtempSync, readdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import pg from 'pg';
import request from 'supertest';

/**
 * «Керування проєктами» end to end: the entrance from the portal, projects and their boards, issues with
 * moves, comments and the checklist, the scoping by the legal entity, the encryption of the texts.
 * Against a local Postgres only (a database of its own, dropped before the run).
 */
const BASE = process.env['TEST_PG'] ?? 'postgres://postgres:postgres@localhost:5432';
const DB = 'projects_e2e';

describe('projects — SSO, boards, issues, scoping', () => {
  let app: INestApplication;
  let jwks: Server;
  let privateKey: CryptoKey;
  let pgAvailable = true;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: `${BASE}/postgres` });
    try {
      await admin.connect();
    } catch {
      pgAvailable = false;
      return;
    }
    await admin.query(`DROP DATABASE IF EXISTS ${DB}`);
    await admin.query(`CREATE DATABASE ${DB}`);
    await admin.end();

    const pair = await generateKeyPair('ES256');
    privateKey = pair.privateKey;
    const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'portal-1', alg: 'ES256', use: 'sig' };
    // the key of the tickets is pinned in the settings of the module; the portal «answers» with another one
    process.env['PORTAL_TICKET_JWKS'] = JSON.stringify({ keys: [jwk] });
    const rogue = await generateKeyPair('ES256');
    const rogueJwk = { ...(await exportJWK(rogue.publicKey)), kid: 'portal-1', alg: 'ES256', use: 'sig' };
    jwks = createServer((_req, res) => res.end(JSON.stringify({ keys: [rogueJwk] })));
    await new Promise<void>((ok) => jwks.listen(0, ok));
    process.env['PORTAL_JWKS_URL'] = `http://127.0.0.1:${(jwks.address() as AddressInfo).port}/jwks`;
    process.env['DATABASE_URL'] = `${BASE}/${DB}`;
    process.env['DB_MIGRATIONS_RUN'] = 'true';
    process.env['MAIL_DIR'] = mkdtempSync(join(tmpdir(), 'projects-mail-'));

    const { AppModule } = await import('./app.module.js');
    const { validationExceptionFactory } = await import('./common/validators/validation.js');
    const ref = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = ref.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: validationExceptionFactory,
      }),
    );
    await app.init();
    // the module lets in only the people invited in it (by a head of the company; the first one — the command line)
    const raw = new pg.Client({ connectionString: `${BASE}/${DB}` });
    await raw.connect();
    await raw.query(
      `INSERT INTO legal_entities (edrpou, name) VALUES ('12345678', 'ТОВ «Вигадана компанія»'), ('87654321', 'ТОВ «Інша»')`,
    );
    for (const [email, edrpou] of [
      ['pm@example.com', '12345678'],
      ['taras@example.com', '12345678'],
      ['other@example.com', '87654321'],
    ]) {
      await raw.query(
        `INSERT INTO access_invitations (email, role, legal_entity_id, expires_at)
         VALUES ($1, 'HR', (SELECT id FROM legal_entities WHERE edrpou = $2), now() + interval '14 days')`,
        [email, edrpou],
      );
    }
    await raw.end();
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    jwks?.close();
  });

  const ticket = (over: Record<string, unknown> = {}, aud = 'projects', jti: string = crypto.randomUUID()) =>
    new SignJWT({
      typ: 'sso',
      email: 'pm@example.com',
      name: 'Олена Вигадана',
      role: 'HR',
      company: { code: '12345678', name: 'ТОВ «Вигадана компанія»' },
      next: '/projects/',
      ...over,
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'portal-1' })
      .setSubject((over['sub'] as string) ?? '22222222-2222-4222-8222-222222222222')
      .setIssuer('mr-identity')
      .setAudience(aud)
      .setJti(jti)
      .setExpirationTime('60s')
      .sign(privateKey);

  const signIn = async (over: Record<string, unknown> = {}) => {
    const res = await http().get(`/api/auth/sso?ticket=${await ticket(over)}`);
    const cookie = (res.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) =>
      c.startsWith('mr_projects='),
    );
    return { res, cookie: cookie?.split(';')[0] ?? '' };
  };

  let olena = '';
  let taras = '';
  let stranger = '';
  const tarasId = '33333333-3333-4333-8333-333333333333';
  const key = encodeURIComponent('ПВ');
  const ref = (n: number) => encodeURIComponent(`ПВ-${n}`);

  it('a ticket of the portal signs in; a ticket of another module does not', async () => {
    if (!pgAvailable) return;
    const signed = await signIn();
    expect(signed.res.status).toBe(302);
    expect(signed.res.headers['location']).toBe('/projects/');
    olena = signed.cookie;
    taras = (await signIn({ sub: tarasId, email: 'taras@example.com', name: 'Тарас Умовний' })).cookie;
    stranger = (
      await signIn({
        sub: '44444444-4444-4444-8444-444444444444',
        email: 'other@example.com',
        company: { code: '87654321', name: 'ТОВ «Інша»' },
      })
    ).cookie;
    // from the portal — «Вийти» goes back to the portal; through the sign-in page of the module — to that page
    const fromPortal = await http().get('/api/auth/session').set('Cookie', olena).expect(200);
    expect(fromPortal.body.user.via).toBe('portal');
    const viaLogin = await http()
      .get(`/api/auth/sso?ticket=${await ticket()}`)
      .set('Cookie', 'mr_projects_entry=login');
    const loginCookies = viaLogin.headers['set-cookie'] as unknown as string[];
    expect(loginCookies.some((c) => c.startsWith('mr_projects_entry=;'))).toBe(true);
    const viaCookie = loginCookies.find((c) => c.startsWith('mr_projects='))!.split(';')[0]!;
    const viaSession = await http().get('/api/auth/session').set('Cookie', viaCookie).expect(200);
    expect(viaSession.body.user.via).toBe('login');
    const other = await http().get(`/api/auth/sso?ticket=${await ticket({}, 'kadry')}`);
    expect(other.headers['location']).toBe('/projects/signin?reason=sso');
    // not invited in the module — no entrance, whatever the portal says
    const uninvited = await signIn({ sub: '99999999-9999-4999-8999-999999999999', email: 'nobody@example.com' });
    expect(uninvited.res.headers['location']).toBe('/projects/signin?reason=no-access');
    await http().get('/api/projects').expect(401);
  });

  it('the temporary access of the vendor: the session of the module ends with it', async () => {
    if (!pgAvailable) return;
    const until = Math.floor(Date.now() / 1000) + 120;
    const { res, cookie } = await signIn({ accessUntil: until });
    expect(res.status).toBe(302);
    const token = decodeURIComponent(cookie.split('=')[1] ?? '');
    const claims = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as {
      exp: number;
      lim: number;
    };
    expect(claims.lim).toBe(until);
    expect(claims.exp).toBeLessThanOrEqual(until);
    const set = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('mr_projects='))!;
    expect(Number(/Max-Age=(\d+)/.exec(set)?.[1])).toBeLessThanOrEqual(120);
  });

  it('a project from a template: the key is checked and unique, the columns come from the template', async () => {
    if (!pgAvailable) return;
    const bad = await http().post('/api/projects').set('Cookie', olena).send({ name: 'x', key: '1A' });
    expect(bad.status).toBe(400);
    expect(bad.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(['name', 'key']));
    const created = await http()
      .post('/api/projects')
      .set('Cookie', olena)
      .send({ name: 'Портал вступника 3.0', key: 'пв', template: 'support', description: 'Секретний опис' })
      .expect(201);
    expect(created.body).toMatchObject({ key: 'ПВ', type: 'kanban', starred: true, canManage: true });
    expect(created.body.columns.map((c: { name: string }) => c.name)).toEqual([
      'Нові звернення',
      'У роботі',
      'Чекаємо відповіді',
      'Вирішено',
    ]);
    expect(created.body).toMatchObject({ myRole: 'lead', canEdit: true });
    const again = await http().post('/api/projects').set('Cookie', taras).send({ name: 'Інший', key: 'ПВ' });
    expect(again.status).toBe(409);
    expect(again.body.message).toMatch(/ПВ/);
  });

  it('access: a new project is seen by its members only; a viewer reads and comments, a member works', async () => {
    if (!pgAvailable) return;
    // Taras is a colleague, not a member yet — the project is «not found» for him and not in his list
    await http().get(`/api/projects/${key}`).set('Cookie', taras).expect(404);
    const list = await http().get('/api/projects').set('Cookie', taras).expect(200);
    expect(list.body.some((p: { key: string }) => p.key === 'ПВ')).toBe(false);
    // only the lead manages the access
    await http().get(`/api/projects/${key}/members`).set('Cookie', taras).expect(404);
    const before = await http().get(`/api/projects/${key}/members`).set('Cookie', olena).expect(200);
    expect(before.body.members.map((m: { role: string }) => m.role)).toEqual(['lead']);
    expect(before.body.candidates.some((c: { id: string }) => c.id === tarasId)).toBe(true);
    // a viewer: sees, cannot be an assignee, cannot create
    await http()
      .post(`/api/projects/${key}/members`)
      .set('Cookie', olena)
      .send({ accountIds: [tarasId], role: 'viewer' })
      .expect(201);
    const seen = await http().get(`/api/projects/${key}`).set('Cookie', taras).expect(200);
    expect(seen.body).toMatchObject({ myRole: 'viewer', canEdit: false, canManage: false });
    await http().post(`/api/projects/${key}/issues`).set('Cookie', taras).send({ title: 'Спроба' }).expect(403);
    const noAssignee = await http()
      .post(`/api/projects/${key}/issues`)
      .set('Cookie', olena)
      .send({ title: 'Спроба', assigneeId: tarasId });
    expect(noAssignee.status).toBe(400);
    expect(noAssignee.body.message).toMatch(/Доступ/);
    await http()
      .post(`/api/projects/${key}/members`)
      .set('Cookie', taras)
      .send({ accountIds: [tarasId], role: 'member' })
      .expect(403);
    // a member works; a letter «you were added» waits in the queue
    const changed = await http()
      .patch(`/api/projects/${key}/members/${tarasId}`)
      .set('Cookie', olena)
      .send({ role: 'member' })
      .expect(200);
    expect(changed.body.members.find((m: { id: string }) => m.id === tarasId).role).toBe('member');
    await http().delete(`/api/projects/${key}/members/${changed.body.members[0].id}`).set('Cookie', olena).expect(400);
  });

  it('issues: numbers in order, a card at the top, moves between columns, the history', async () => {
    if (!pgAvailable) return;
    const first = await http()
      .post(`/api/projects/${key}/issues`)
      .set('Cookie', olena)
      .send({ title: 'Помилка завантаження PDF', type: 'bug', priority: 'high', assigneeId: tarasId })
      .expect(201);
    expect(first.body).toMatchObject({ key: 'ПВ-1', type: 'bug', assignee: { fullName: 'Тарас Умовний' } });
    await http().post(`/api/projects/${key}/issues`).set('Cookie', taras).send({ title: 'Друга' }).expect(201);
    const top = await http()
      .post(`/api/projects/${key}/issues`)
      .set('Cookie', taras)
      .send({ title: 'Нагорі', top: true })
      .expect(201);
    expect(top.body.key).toBe('ПВ-3');
    let board = await http().get(`/api/projects/${key}/board`).set('Cookie', olena).expect(200);
    expect(board.body.columns[0].cards.map((c: { key: string }) => c.key)).toEqual(['ПВ-3', 'ПВ-1', 'ПВ-2']);

    const progress = board.body.columns[1].id;
    const done = board.body.columns[3].id;
    await http()
      .post(`/api/issues/${ref(1)}/move`)
      .set('Cookie', taras)
      .send({ columnId: progress, index: 0 })
      .expect(200);
    await http()
      .post(`/api/issues/${ref(2)}/move`)
      .set('Cookie', taras)
      .send({ columnId: progress, index: 0 })
      .expect(200);
    // within a column: ПВ-1 back to the top
    await http()
      .post(`/api/issues/${ref(1)}/move`)
      .set('Cookie', taras)
      .send({ columnId: progress, index: 0 })
      .expect(200);
    board = await http().get(`/api/projects/${key}/board`).set('Cookie', olena).expect(200);
    expect(board.body.columns[1].cards.map((c: { key: string }) => c.key)).toEqual(['ПВ-1', 'ПВ-2']);
    await http()
      .post(`/api/issues/${ref(1)}/move`)
      .set('Cookie', taras)
      .send({ columnId: done, index: 0 })
      .expect(200);
    const card = await http()
      .get(`/api/issues/${ref(1)}`)
      .set('Cookie', olena)
      .expect(200);
    expect(card.body.column.name).toBe('Вирішено');
    expect(card.body.resolvedAt).not.toBeNull();
    expect(card.body.history.map((h: { kind: string; to: string | null }) => [h.kind, h.to])).toEqual([
      ['moved', 'Вирішено'],
      ['moved', 'У роботі'],
      ['created', 'Нові звернення'],
    ]);
    // the start page of Taras: ПВ-2 is his and open; Olena moved nothing of his
    const home = await http().get('/api/home').set('Cookie', olena).expect(200);
    expect(home.body.activity.length).toBeGreaterThan(0);
    expect(home.body.recent[0]).toMatchObject({ key: 'ПВ', starred: true, openIssues: 2 });
  });

  it('the card: fields, epic, comments, checklist; the description and comments are encrypted', async () => {
    if (!pgAvailable) return;
    const epic = await http()
      .post(`/api/projects/${key}/issues`)
      .set('Cookie', olena)
      .send({ title: 'Подача заяви', type: 'epic' })
      .expect(201);
    expect(epic.body.key).toBe('ПВ-4');
    const wrongParent = await http()
      .patch(`/api/issues/${ref(2)}`)
      .set('Cookie', olena)
      .send({ parentKey: 'ПВ-3' });
    expect(wrongParent.status).toBe(400);
    const updated = await http()
      .patch(`/api/issues/${ref(2)}`)
      .set('Cookie', olena)
      .send({
        title: 'Друга задача',
        description: 'Вигаданий опис задачі',
        labels: ['Клієнт', 'клієнт', ' 1С '],
        storyPoints: 5,
        dueDate: '2026-11-27',
        parentKey: 'пв-4',
        cover: '#1F6F6A',
      })
      .expect(200);
    expect(updated.body).toMatchObject({
      title: 'Друга задача',
      labels: ['клієнт', '1с'],
      storyPoints: 5,
      dueDate: '2026-11-27',
      cover: '#1f6f6a',
      epic: { key: 'ПВ-4' },
      parent: { key: 'ПВ-4' },
    });
    const descriptionEvent = updated.body.history.find((h: { field: string }) => h.field === 'description');
    expect(descriptionEvent).toMatchObject({ from: null, to: null });

    const comment = await http()
      .post(`/api/issues/${ref(2)}/comments`)
      .set('Cookie', taras)
      .send({ body: 'Перевірив — працює' })
      .expect(201);
    expect(comment.body).toMatchObject({ mine: true, author: { fullName: 'Тарас Умовний' } });
    await http()
      .patch(`/api/issues/${ref(2)}/comments/${comment.body.id}`)
      .set('Cookie', olena)
      .send({ body: 'чуже' })
      .expect(403);
    let items = await http()
      .post(`/api/issues/${ref(2)}/checklist`)
      .set('Cookie', olena)
      .send({ text: 'Перший' });
    items = await http()
      .post(`/api/issues/${ref(2)}/checklist`)
      .set('Cookie', olena)
      .send({ text: 'Другий' });
    expect(items.body.map((i: { text: string }) => i.text)).toEqual(['Перший', 'Другий']);
    items = await http()
      .patch(`/api/issues/${ref(2)}/checklist/${items.body[0].id}`)
      .set('Cookie', olena)
      .send({ done: true })
      .expect(200);
    const board = await http().get(`/api/projects/${key}/board`).set('Cookie', olena).expect(200);
    const card = board.body.columns[1].cards.find((c: { key: string }) => c.key === 'ПВ-2');
    expect(card).toMatchObject({ checklist: { done: 1, total: 2 }, comments: 1, epic: { key: 'ПВ-4' } });

    const raw = new pg.Client({ connectionString: `${BASE}/${DB}` });
    await raw.connect();
    const stored = await raw.query(
      `SELECT i.description, c.body, p.description AS pd FROM issues i
         JOIN issue_comments c ON c.issue_id = i.id JOIN projects p ON p.id = i.project_id WHERE i.number = 2`,
    );
    await raw.end();
    expect(stored.rows[0].description).toMatch(/^enc:v1:/);
    expect(stored.rows[0].body).toMatch(/^enc:v1:/);
    expect(stored.rows[0].pd).toMatch(/^enc:v1:/);
  });

  it('another legal entity sees nothing; only the lead or a manager changes the settings', async () => {
    if (!pgAvailable) return;
    expect((await http().get('/api/projects').set('Cookie', stranger).expect(200)).body).toEqual([]);
    await http().get(`/api/projects/${key}/board`).set('Cookie', stranger).expect(404);
    await http()
      .get(`/api/issues/${ref(1)}`)
      .set('Cookie', stranger)
      .expect(404);
    await http()
      .patch(`/api/issues/${ref(1)}`)
      .set('Cookie', stranger)
      .send({ title: 'x' })
      .expect(404);
    // an assignee of another legal entity is refused
    const foreign = await http()
      .patch(`/api/issues/${ref(1)}`)
      .set('Cookie', olena)
      .send({ assigneeId: '44444444-4444-4444-8444-444444444444' });
    expect(foreign.status).toBe(400);
    // Taras is neither the lead nor a manager
    await http().patch(`/api/projects/${key}`).set('Cookie', taras).send({ name: 'Нове' }).expect(403);
    const view = await http().get(`/api/projects/${key}`).set('Cookie', taras).expect(200);
    expect(view.body.canManage).toBe(false);
    // columns: a column with issues is not removed; an empty one is
    const added = await http()
      .post(`/api/projects/${key}/columns`)
      .set('Cookie', olena)
      .send({ name: 'Тестування', category: 'progress', wipLimit: 2 })
      .expect(201);
    expect(added.body.columns.map((c: { name: string }) => c.name)).toEqual([
      'Нові звернення',
      'У роботі',
      'Чекаємо відповіді',
      'Тестування',
      'Вирішено',
    ]);
    const testing = added.body.columns[3].id;
    const busy = added.body.columns[1].id;
    await http().delete(`/api/projects/${key}/columns/${busy}`).set('Cookie', olena).expect(409);
    const moved = await http()
      .patch(`/api/projects/${key}/columns/${testing}`)
      .set('Cookie', olena)
      .send({ position: 0 })
      .expect(200);
    expect(moved.body.columns[0].name).toBe('Тестування');
    await http().delete(`/api/projects/${key}/columns/${testing}`).set('Cookie', olena).expect(200);
    // an archived project is read only
    await http().patch(`/api/projects/${key}`).set('Cookie', olena).send({ archived: true }).expect(200);
    await http().post(`/api/projects/${key}/issues`).set('Cookie', olena).send({ title: 'x' }).expect(403);
    await http().patch(`/api/projects/${key}`).set('Cookie', olena).send({ archived: false }).expect(200);
    // an issue is removed by its author or the lead: Taras may not remove the issue of Olena
    await http()
      .delete(`/api/issues/${ref(1)}`)
      .set('Cookie', taras)
      .expect(403);
    await http()
      .delete(`/api/issues/${ref(3)}`)
      .set('Cookie', taras)
      .expect(204);
    await http()
      .get(`/api/issues/${ref(3)}`)
      .set('Cookie', olena)
      .expect(404);
  });
  it('a column with issues is removed with moving them; the dashboard of the lead counts by stages', async () => {
    if (!pgAvailable) return;
    const added = await http()
      .post(`/api/projects/${key}/columns`)
      .set('Cookie', olena)
      .send({ name: 'Відкладено', category: 'todo' })
      .expect(201);
    const parked = added.body.columns.find((c: { name: string }) => c.name === 'Відкладено').id;
    const first = added.body.columns[0];
    const issue = await http()
      .post(`/api/projects/${key}/issues`)
      .set('Cookie', olena)
      .send({ title: 'Перенести в архів', columnId: parked, labels: ['архів'], dueDate: '2020-01-10' })
      .expect(201);
    await http().delete(`/api/projects/${key}/columns/${parked}`).set('Cookie', olena).expect(409);
    await http().delete(`/api/projects/${key}/columns/${parked}?moveTo=${parked}`).set('Cookie', olena).expect(400);
    const after = await http()
      .delete(`/api/projects/${key}/columns/${parked}?moveTo=${first.id}`)
      .set('Cookie', olena)
      .expect(200);
    expect(after.body.columns.some((c: { name: string }) => c.name === 'Відкладено')).toBe(false);
    const moved = await http()
      .get(`/api/issues/${encodeURIComponent(issue.body.key)}`)
      .set('Cookie', olena)
      .expect(200);
    expect(moved.body.column.id).toBe(first.id);
    expect(
      moved.body.history.some((e: { kind: string; to: string }) => e.kind === 'moved' && e.to === first.name),
    ).toBe(true);

    // the dashboard: the lead sees his project by stages; a colleague who leads nothing — not
    const dash = await http().get('/api/dashboard').set('Cookie', olena).expect(200);
    const pv = dash.body.projects.find((p: { key: string }) => p.key === 'ПВ');
    expect(pv.stages.map((s: { name: string }) => s.name)).toEqual(
      after.body.columns.map((c: { name: string }) => c.name),
    );
    expect(pv.total).toBe(pv.stages.reduce((n: number, s: { count: number }) => n + s.count, 0));
    expect(pv.overdue).toBeGreaterThanOrEqual(1);
    expect(dash.body.weekly).toHaveLength(6);
    expect(
      dash.body.attention.some(
        (a: { kind: string; issueKey?: string }) => a.kind === 'overdue' && a.issueKey === issue.body.key,
      ),
    ).toBe(true);
    // no titles of issues leave the server
    expect(JSON.stringify(dash.body)).not.toContain('Перенести в архів');
    await http().get('/api/dashboard?days=5').set('Cookie', olena).expect(400);
    await http()
      .get(`/api/dashboard?project=${encodeURIComponent('ЖЖ')}`)
      .set('Cookie', olena)
      .expect(404);
    await http().get('/api/dashboard').set('Cookie', taras).expect(403);
    await http().get('/api/dashboard').set('Cookie', stranger).expect(403);
  });
  it('notifications: the watchers get one letter for the changes of an issue, never its texts; links unsubscribe', async () => {
    if (!pgAvailable) return;
    const { NotificationsService } = await import('./notifications/notifications.service.js');
    const { MailService } = await import('./notifications/mail.service.js');
    const { signUnsubscribe } = await import('./notifications/utils/unsubscribe.utils.js');
    const { loadEnv } = await import('./config/env.js');
    const notifications = app.get(NotificationsService);
    const mail = app.get(MailService);
    const letters: { to: string; subject: string; text: string; html: string }[] = [];
    const original = mail.send.bind(mail);
    mail.send = async (to, letter, link) => {
      letters.push({ to, ...letter });
      return original(to, letter, link);
    };
    const db = new pg.Client({ connectionString: `${BASE}/${DB}` });
    await db.connect();
    try {
      // nothing old is mailed: the history so far was taken into the queue already or is not watched by Taras
      await notifications.tick();
      await db.query(`UPDATE notification_queue SET sent_at = now() WHERE sent_at IS NULL`);
      letters.length = 0;

      // Olena gives Taras an issue, changes it and comments — Taras watches it as its assignee
      const made = await http()
        .post(`/api/projects/${key}/issues`)
        .set('Cookie', olena)
        .send({ title: 'Звіт для ТЦК', assigneeId: tarasId, priority: 'low' })
        .expect(201);
      const issue = encodeURIComponent(made.body.key);
      await http()
        .patch(`/api/issues/${issue}`)
        .set('Cookie', olena)
        .send({ priority: 'high', dueDate: '2030-12-05' })
        .expect(200);
      await http()
        .post(`/api/issues/${issue}/comments`)
        .set('Cookie', olena)
        .send({ body: 'Секретний коментар про працівника' })
        .expect(201);
      const viewed = await http().get(`/api/issues/${issue}`).set('Cookie', taras).expect(200);
      expect(viewed.body).toMatchObject({ watching: true, canEdit: true });
      expect(viewed.body.watchers.map((w: { id: string }) => w.id)).toEqual(expect.arrayContaining([tarasId]));

      const first = await notifications.tick();
      expect(first?.queued).toBeGreaterThanOrEqual(1);
      // one row for Taras and the issue (all the changes together), none for Olena — she made them
      const queue = await db.query(
        `SELECT account_id, kind, jsonb_array_length(items) AS n FROM notification_queue WHERE sent_at IS NULL AND kind = 'change'`,
      );
      expect(queue.rows).toHaveLength(1);
      expect(queue.rows[0].account_id).toBe(tarasId);
      expect(queue.rows[0].n).toBeGreaterThanOrEqual(3);
      // within the 10 minutes of grouping nothing leaves
      expect((await notifications.tick())?.sent).toBe(0);
      await db.query(`UPDATE notification_queue SET send_after = now() - interval '1 minute' WHERE sent_at IS NULL`);
      const second = await notifications.tick();
      expect(second?.sent).toBe(1);
      const letter = letters.find((l) => l.to === 'taras@example.com')!;
      expect(letter.subject).toContain(made.body.key);
      expect(letter.text).toContain('Термін: — → 05.12.2030');
      expect(letter.text).toContain('Створено');
      // a priority is not mailed by default («оцінка або пріоритет» is off)
      expect(letter.text).not.toContain('Пріоритет');
      expect(letter.html + letter.text).not.toContain('Секретний коментар');
      expect(letter.html).toContain('Відписатися');
      expect(readdirSync(process.env['MAIL_DIR']!).length).toBeGreaterThanOrEqual(1);

      // «Стежу» off — the next change is not mailed to Taras
      await http().put(`/api/issues/${issue}/watch`).set('Cookie', taras).send({ watching: false }).expect(200);
      await http().patch(`/api/issues/${issue}`).set('Cookie', olena).send({ priority: 'medium' }).expect(200);
      await notifications.tick();
      const none = await db.query(
        `SELECT count(*)::int AS n FROM notification_queue WHERE sent_at IS NULL AND kind = 'change'`,
      );
      expect(none.rows[0].n).toBe(0);

      // the settings: «assigned» cannot be turned off
      const saved = await http()
        .put('/api/notifications/settings')
        .set('Cookie', taras)
        .send({ cadence: 'hourly', events: { assigned: false, comment: false } })
        .expect(200);
      expect(saved.body).toMatchObject({ cadence: 'hourly', events: { assigned: true, comment: false }, muted: false });
      await http().put('/api/notifications/settings').set('Cookie', taras).send({ cadence: 'often' }).expect(400);

      // a link of a letter works without signing in; a forged one does not
      const token = signUnsubscribe({ a: tarasId, k: 'all' }, loadEnv().unsubscribeKey);
      await http()
        .post('/api/notifications/unsubscribe')
        .send({ t: `${token}x` })
        .expect(403);
      const off = await http()
        .post(`/api/notifications/unsubscribe?t=${encodeURIComponent(token)}`)
        .type('form')
        .send({ 'List-Unsubscribe': 'One-Click' })
        .expect(200);
      expect(off.body).toEqual({ done: 'all' });
      const muted = await http().get('/api/notifications/settings').set('Cookie', taras).expect(200);
      expect(muted.body.muted).toBe(true);
      // the external tick is off in this setup
      await http().post('/api/internal/notifications/tick').expect(404);
    } finally {
      mail.send = original;
      await db.end();
    }
  });

  it('time: Fibonacci story points, hours, work log, subtasks with their time, deadline, workload, xlsx, PDF', async () => {
    if (!pgAvailable) return;
    // story points — Fibonacci only
    await http()
      .patch(`/api/issues/${ref(2)}`)
      .set('Cookie', olena)
      .send({ storyPoints: 4 })
      .expect(400);
    const story = await http()
      .post(`/api/projects/${key}/issues`)
      .set('Cookie', olena)
      .send({
        title: 'Маршрут погодження',
        type: 'story',
        storyPoints: 8,
        estimateMinutes: 240,
        startDate: '2026-11-17',
        startTime: '09:00',
        dueDate: '2026-12-05',
        dueTime: '18:00',
      })
      .expect(201);
    const sref = encodeURIComponent(story.body.key);
    expect(story.body).toMatchObject({ storyPoints: 8, estimateMinutes: 240, dueTime: '18:00', startTime: '09:00' });
    await http().patch(`/api/issues/${sref}`).set('Cookie', olena).send({ startDate: '2026-12-10' }).expect(400);
    // a subtask is a full issue: its own estimate, assignee, dates
    const sub = await http()
      .post(`/api/projects/${key}/issues`)
      .set('Cookie', olena)
      .send({
        title: 'Паралельні кроки',
        type: 'subtask',
        parentKey: story.body.key,
        storyPoints: 5,
        estimateMinutes: 600,
        dueDate: '2026-11-28',
      })
      .expect(201);
    const subRef = encodeURIComponent(sub.body.key);
    expect(sub.body.parent.key).toBe(story.body.key);
    // the story on the board shows the progress of its subtasks (Jira): 0 of 1, then 1 of 1 when it is done
    const storyCard = async () => {
      const b = await http().get(`/api/projects/${key}/board`).set('Cookie', olena).expect(200);
      return b.body.columns
        .flatMap((c: { cards: { key: string }[] }) => c.cards)
        .find((c: { key: string }) => c.key === story.body.key);
    };
    expect(await storyCard()).toMatchObject({ childCount: 1, childDone: 0 });
    const cols = (await http().get(`/api/projects/${key}/board`).set('Cookie', olena).expect(200)).body.columns;
    const doneCol = cols.find((c: { category: string }) => c.category === 'done').id;
    const firstCol = cols[0].id;
    await http().post(`/api/issues/${subRef}/move`).set('Cookie', olena).send({ columnId: doneCol, index: 0 }).expect(200);
    expect(await storyCard()).toMatchObject({ childCount: 1, childDone: 1 });
    await http().post(`/api/issues/${subRef}/move`).set('Cookie', olena).send({ columnId: firstCol, index: 0 }).expect(200);
    // the work log: 2г 30хв on the subtask, 2 h on the story
    const logged = await http()
      .post(`/api/issues/${subRef}/worklogs`)
      .set('Cookie', olena)
      .send({ minutes: 150, date: '2026-11-24', time: '10:00', comment: 'Вигаданий опис роботи' })
      .expect(201);
    expect(logged.body.items[0]).toMatchObject({ minutes: 150, date: '2026-11-24', time: '10:00', canEdit: true });
    expect(logged.body.tracking.own).toEqual({ estimate: 600, spent: 150, remaining: 450 });
    await http()
      .post(`/api/issues/${sref}/worklogs`)
      .set('Cookie', olena)
      .send({ minutes: 120, date: '2026-11-23', time: '14:30', remainingMinutes: 60 })
      .expect(201);
    await http()
      .post(`/api/issues/${sref}/worklogs`)
      .set('Cookie', olena)
      .send({ minutes: 0, date: '2026-11-23', time: '14:30' })
      .expect(400);
    const card = await http().get(`/api/issues/${sref}`).set('Cookie', olena).expect(200);
    expect(card.body.tracking).toEqual({
      own: { estimate: 240, spent: 120, remaining: 60 },
      children: { estimate: 600, spent: 150, remaining: 450 },
      total: { estimate: 840, spent: 270, remaining: 510 },
    });
    expect(card.body.children[0]).toMatchObject({
      key: sub.body.key,
      type: 'subtask',
      storyPoints: 5,
      time: { spent: 150 },
    });
    const all = await http().get(`/api/issues/${sref}/worklogs?children=true`).set('Cookie', olena).expect(200);
    expect(all.body.items.map((w: { issueKey: string }) => w.issueKey)).toEqual([sub.body.key, story.body.key]);
    // the comment of a record is encrypted in the database
    const db = new pg.Client({ connectionString: `${BASE}/${DB}` });
    await db.connect();
    try {
      const raw = await db.query(`SELECT comment FROM issue_worklogs WHERE comment IS NOT NULL`);
      expect(raw.rows[0].comment).not.toContain('Вигаданий');
    } finally {
      await db.end();
    }
    // someone else's record — not his to change; the author changes and removes his own
    const id = logged.body.items[0].id;
    await http()
      .patch(`/api/issues/${subRef}/worklogs/${id}`)
      .set('Cookie', stranger)
      .send({ minutes: 10 })
      .expect(404);
    const changed = await http()
      .patch(`/api/issues/${subRef}/worklogs/${id}`)
      .set('Cookie', olena)
      .send({ minutes: 180, time: '09:30' })
      .expect(200);
    expect(changed.body.items[0]).toMatchObject({ minutes: 180, time: '09:30' });
    // the deadline of the project, with the hour; the list shows it with the progress
    const project = await http()
      .patch(`/api/projects/${key}`)
      .set('Cookie', olena)
      .send({ startDate: '2026-11-01', deadlineDate: '2026-12-19', deadlineTime: '18:00', remindDays: [1, 7, 7] })
      .expect(200);
    expect(project.body).toMatchObject({ deadlineDate: '2026-12-19', deadlineTime: '18:00', remindDays: [7, 1] });
    await http().patch(`/api/projects/${key}`).set('Cookie', olena).send({ startDate: '2027-01-01' }).expect(400);
    const list = await http().get('/api/projects').set('Cookie', olena).expect(200);
    const mine = list.body.find((p: { key: string }) => p.key === 'ПВ');
    expect(mine).toMatchObject({ deadlineDate: '2026-12-19', deadlineTime: '18:00' });
    expect(mine.progress).toBeGreaterThanOrEqual(0);
    // the Gantt chart and the load of the people
    const load = await http().get('/api/workload?from=2026-11-02&to=2027-01-24').set('Cookie', olena).expect(200);
    const gantt = load.body.projects.find((p: { key: string }) => p.key === 'ПВ');
    expect(gantt).toMatchObject({ deadlineDate: '2026-12-19', start: '2026-11-01' });
    expect(gantt.issues.find((i: { key: string }) => i.key === sub.body.key)).toMatchObject({
      parentKey: story.body.key,
      endSet: true,
    });
    await http().get('/api/workload?from=2026-12-01&to=2026-11-01').set('Cookie', olena).expect(400);
    await http().patch(`/api/workload/people/${tarasId}`).set('Cookie', taras).send({ weekHours: 30 }).expect(200);
    await http()
      .patch('/api/workload/people/22222222-2222-4222-8222-222222222222')
      .set('Cookie', taras)
      .send({ weekHours: 30 })
      .expect(403);
    const book = await http()
      .get('/api/workload/export')
      .set('Cookie', olena)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(book.headers['content-type']).toContain('spreadsheetml');
    expect((book.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    // the PDF «дашборд працівника»: himself and the people of his projects; a stranger — no
    const people = await http().get('/api/reports/people').set('Cookie', olena).expect(200);
    expect(people.body.map((p: { id: string }) => p.id)).toContain('22222222-2222-4222-8222-222222222222');
    const pdf = await http()
      .post('/api/reports/people/pdf')
      .set('Cookie', olena)
      .send({ from: '2026-11-02', to: '2026-11-29', people: ['22222222-2222-4222-8222-222222222222'] })
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    await http()
      .post('/api/reports/people/pdf')
      .set('Cookie', stranger)
      .send({ from: '2026-11-02', to: '2026-11-29', people: ['22222222-2222-4222-8222-222222222222'] })
      .expect(403);
    await http().delete(`/api/issues/${subRef}/worklogs/${id}`).set('Cookie', olena).expect(200);
  });
});
