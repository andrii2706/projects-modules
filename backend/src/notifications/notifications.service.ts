import {
  ForbiddenException,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { returned } from '../common/utils/sql.utils.js';
import { loadEnv } from '../config/env.js';
import { DashboardService } from '../dashboard/dashboard.service.js';
import { issueKey } from '../issues/utils/issue.utils.js';
import { AccessService } from '../projects/access.service.js';
import { MANAGER_ROLES } from '../projects/projects.constants.js';
import { progressSql } from '../projects/projects.service.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import type { DashboardAlert } from '../shared/interfaces/dashboard.interface.js';
import type {
  DigestCadence,
  NotificationSettingsView,
  NotifyCadence,
  NotifyEvent,
  QueuedChange,
  UnsubscribeResult,
} from '../shared/interfaces/notification.interface.js';
import type { ProjectRole } from '../shared/interfaces/project.interface.js';
import { vocabularyOf } from '../projects/industry.constants.js';
import { MailService } from './mail.service.js';
import {
  CHANGES_PER_ISSUE,
  DEFAULT_EVENTS,
  EVENTS_PER_TICK,
  HOURLY_CAP,
  ISSUES_PER_LETTER,
  KEEP_SENT_DAYS,
  LETTERS_PER_TICK,
  LOCKED_EVENTS,
  MAX_ATTEMPTS,
  MORNING_HOUR,
  NOTIFY_EVENTS,
  TICK_MS,
} from './notifications.constants.js';
import type { UpdateNotificationSettingsDto } from './notifications.dto.js';
import {
  changesLetter,
  deadlineLetter,
  digestLetter,
  dueLetter,
  memberLetter,
  type DueItem,
  type Letter,
  type LetterIssue,
  type LetterLinks,
} from './utils/letters.utils.js';
import {
  eventCategory,
  issueSubject,
  kyivDate,
  kyivParts,
  mergeChanges,
  mondayOf,
  sendAfter,
} from './utils/notify.utils.js';
import { readUnsubscribe, signUnsubscribe, type UnsubscribeToken } from './utils/unsubscribe.utils.js';

/** One worker at a time across the instances of the API (pg_try_advisory_lock). */
const LOCK_KEY = 73_104_421;

interface SettingsRow {
  events: Partial<Record<NotifyEvent, boolean>> | null;
  cadence: NotifyCadence | null;
  quiet_nights: boolean | null;
  digest: DigestCadence | null;
  muted: boolean | null;
}

interface EventRow {
  id: string;
  issue_id: string;
  actor_id: string | null;
  kind: string;
  field: string | null;
  from_value: string | null;
  to_value: string | null;
  at: Date;
  project_id: string;
}

interface ProjectAccessRow {
  id: string;
  lead_id: string | null;
  created_by: string | null;
}

interface QueueRow {
  id: string;
  account_id: string;
  issue_id: string | null;
  project_id: string | null;
  kind: 'change' | 'member' | 'due' | 'deadline' | 'digest';
  items: unknown[];
  attempts: number;
}

/** Whether a setting is on: the always-on ones, the saved value, the default. */
const enabled = (s: SettingsRow | undefined, event: NotifyEvent) =>
  LOCKED_EVENTS.includes(event) || (s?.events?.[event] ?? DEFAULT_EVENTS[event]);

/** The text of a line of «Потребує уваги» in the summary of a lead. */
export function alertLine(a: DashboardAlert): string {
  switch (a.kind) {
    case 'overdue':
      return `${a.issueKey} прострочена на ${a.days} дн.${a.person ? ` · ${a.person.fullName}` : ''}`;
    case 'stale':
      return `${a.issueKey} «У роботі» вже ${a.days} дн. без змін`;
    case 'wip':
      return `${a.projectKey}: «${a.column}» ${(a.count ?? 0) > (a.limit ?? 0) ? 'понад ліміт' : 'на межі ліміту'} (${a.count} з ${a.limit})`;
    case 'idle':
      return `${a.person?.fullName} — ${a.count} не почато, жодної в роботі`;
    case 'unassigned':
      return `${a.count} задач без виконавця в ${a.projectKey}`;
  }
}

/**
 * The e-mail notifications. Nothing is mailed from the request that changed an issue: the history of the issues
 * (issue_events) is read once a minute, the changes go into the queue of each person who watches the issue
 * (grouped: one row per person and issue), and the letters leave when their time comes — after 10 minutes of quiet,
 * at the next hour or in the morning, never at night if asked, at most 10 an hour to a person and 60 a minute for
 * the whole system. A failed letter is tried again later. The texts of comments and descriptions never go out.
 */
@Injectable()
export class NotificationsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly env = loadEnv();
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private warnedOff = false;

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly access: AccessService,
    private readonly mail: MailService,
    private readonly dashboard: DashboardService,
  ) {}

  onApplicationBootstrap() {
    if (this.env.notifyTick !== 'interval' || process.env['VITEST']) return;
    this.timer = setInterval(() => void this.tick().catch((err) => this.logger.error(err)), TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ── the settings of a person ───────────────────────────────────────────

  private async leads(user: ProjectsUser): Promise<number> {
    const [{ count }] = (await this.db.query(
      `SELECT count(*)::int AS count FROM projects
        WHERE ($1::uuid IS NULL OR legal_entity_id = $1) AND archived_at IS NULL
          AND (lead_id = $2 OR (lead_id IS NULL AND created_by = $2))`,
      [this.access.scopeOf(user), user.id],
    )) as { count: number }[];
    return count;
  }

  async settings(user: ProjectsUser): Promise<NotificationSettingsView> {
    const [row] = (await this.db.query(`SELECT * FROM notification_settings WHERE account_id = $1`, [
      user.id,
    ])) as SettingsRow[];
    const leads = await this.leads(user);
    const events = Object.fromEntries(NOTIFY_EVENTS.map((e) => [e, enabled(row, e)])) as Record<NotifyEvent, boolean>;
    return {
      events,
      cadence: row?.cadence ?? 'instant',
      quietNights: row?.quiet_nights ?? true,
      digest: row?.digest ?? (leads ? 'weekly' : 'off'),
      muted: row?.muted ?? false,
      email: user.email,
      leads,
      isManager: this.access.isManager(user),
      mailOn: this.mail.on,
    };
  }

  async saveSettings(user: ProjectsUser, dto: UpdateNotificationSettingsDto): Promise<NotificationSettingsView> {
    const now = await this.settings(user);
    const events = Object.fromEntries(
      NOTIFY_EVENTS.map((e) => [e, LOCKED_EVENTS.includes(e) || (dto.events?.[e] ?? now.events[e])]),
    ) as Record<NotifyEvent, boolean>;
    await this.db.query(
      `INSERT INTO notification_settings (account_id, events, cadence, quiet_nights, digest, muted, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (account_id) DO UPDATE SET events = EXCLUDED.events, cadence = EXCLUDED.cadence,
         quiet_nights = EXCLUDED.quiet_nights, digest = EXCLUDED.digest, muted = EXCLUDED.muted, updated_at = now()`,
      [
        user.id,
        JSON.stringify(events),
        dto.cadence ?? now.cadence,
        dto.quietNights ?? now.quietNights,
        dto.digest ?? now.digest,
        dto.muted ?? now.muted,
      ],
    );
    return this.settings(user);
  }

  /** A link «Відписатися» / «Не стежити» / «Вимкнути підсумок» of a letter — works without signing in. */
  async unsubscribe(raw: string): Promise<UnsubscribeResult> {
    const token = readUnsubscribe(raw, this.env.unsubscribeKey);
    if (!token) throw new ForbiddenException('Посилання пошкоджене або застаріле — змініть налаштування в застосунку');
    if (token.k === 'issue') {
      const [issue] = (await this.db.query(
        `SELECT p.key, i.number FROM issues i JOIN projects p ON p.id = i.project_id WHERE i.id = $1`,
        [token.i],
      )) as { key: string; number: number }[];
      await this.db.query(
        `INSERT INTO issue_watchers (issue_id, account_id, watching) VALUES ($1, $2, false)
         ON CONFLICT (issue_id, account_id) DO UPDATE SET watching = false`,
        [token.i, token.a],
      );
      return { done: 'issue', issueKey: issue ? issueKey(issue.key, issue.number) : undefined };
    }
    const column = token.k === 'all' ? 'muted' : 'digest';
    const value = token.k === 'all' ? true : 'off';
    await this.db.query(
      `INSERT INTO notification_settings (account_id, events, ${column}) VALUES ($1, $2, $3)
       ON CONFLICT (account_id) DO UPDATE SET ${column} = EXCLUDED.${column}, updated_at = now()`,
      [token.a, JSON.stringify(DEFAULT_EVENTS), value],
    );
    return { done: token.k };
  }

  // ── the worker ─────────────────────────────────────────────────────────

  /** One run: the new history into the queue, the morning reminders and summaries, the letters that are due. */
  async tick(now = new Date()): Promise<{ queued: number; reminders: number; digests: number; sent: number } | null> {
    if (this.running) return null;
    this.running = true;
    const lock = this.db.createQueryRunner();
    try {
      await lock.connect();
      const [{ locked }] = (await lock.query(`SELECT pg_try_advisory_lock($1) AS locked`, [LOCK_KEY])) as {
        locked: boolean;
      }[];
      if (!locked) return null;
      try {
        if (!this.mail.on) {
          // no mail server: the history is not kept for later (no flood of old letters when it is set)
          await this.db.query(`UPDATE issue_events SET queued_at = now() WHERE queued_at IS NULL`);
          if (!this.warnedOff) this.logger.warn('SMTP_URL is not set — notification emails are off');
          this.warnedOff = true;
          return { queued: 0, reminders: 0, digests: 0, sent: 0 };
        }
        const queued = await this.collect();
        const reminders = (await this.reminders(now)) + (await this.deadlines(now));
        const digests = await this.digests(now);
        const sent = await this.send();
        await this.db.query(`DELETE FROM notification_queue WHERE sent_at < now() - make_interval(days => $1)`, [
          KEEP_SENT_DAYS,
        ]);
        return { queued, reminders, digests, sent };
      } finally {
        await lock.query(`SELECT pg_advisory_unlock($1)`, [LOCK_KEY]);
      }
    } finally {
      await lock.release();
      this.running = false;
    }
  }

  /** The role of a person in a project, remembered for one run. */
  private roleCache() {
    const cache = new Map<string, Promise<ProjectRole | null>>();
    return (account: { id: string; role: string }, project: ProjectAccessRow) => {
      const key = `${account.id}|${project.id}`;
      if (!cache.has(key)) {
        cache.set(
          key,
          this.access.roleIn(account, {
            id: project.id,
            leadId: project.lead_id,
            createdBy: project.created_by,
          }),
        );
      }
      return cache.get(key)!;
    };
  }

  /** The new events of the history → the queue of the people who watch the issues (and the lead: a new issue). */
  private collect(): Promise<number> {
    return this.db.transaction(async (m) => {
      const events = (await m.query(
        `SELECT e.id, e.issue_id, e.actor_id, e.kind, e.field, e.from_value, e.to_value, e.at, i.project_id
           FROM issue_events e JOIN issues i ON i.id = e.issue_id
          WHERE e.queued_at IS NULL
          ORDER BY e.at LIMIT $1
          FOR UPDATE OF e SKIP LOCKED`,
        [EVENTS_PER_TICK],
      )) as EventRow[];
      if (!events.length) return 0;
      const issueIds = [...new Set(events.map((e) => e.issue_id))];
      const projectIds = [...new Set(events.map((e) => e.project_id))];
      const [watchers, projects, assignees] = await Promise.all([
        m.query(`SELECT issue_id, account_id FROM issue_watchers WHERE issue_id = ANY($1) AND watching`, [
          issueIds,
        ]) as Promise<{ issue_id: string; account_id: string }[]>,
        m.query(`SELECT id, lead_id, created_by FROM projects WHERE id = ANY($1)`, [projectIds]) as Promise<
          ProjectAccessRow[]
        >,
        m.query(`SELECT id, assignee_id FROM issues WHERE id = ANY($1)`, [issueIds]) as Promise<
          { id: string; assignee_id: string | null }[]
        >,
      ]);
      const assigneeOf = new Map(assignees.map((i) => [i.id, i.assignee_id]));
      const projectOf = new Map(projects.map((p) => [p.id, p]));
      const watching = new Map<string, Set<string>>();
      for (const w of watchers) {
        if (!watching.has(w.issue_id)) watching.set(w.issue_id, new Set());
        watching.get(w.issue_id)!.add(w.account_id);
      }
      const people = new Set([...watchers.map((w) => w.account_id), ...projects.map((p) => p.lead_id ?? p.created_by)]);
      const accounts = (await m.query(
        `SELECT a.id, a.role, a.is_active, s.events, s.cadence, s.quiet_nights, s.digest, s.muted
           FROM accounts a LEFT JOIN notification_settings s ON s.account_id = a.id
          WHERE a.id = ANY($1)`,
        [[...people].filter(Boolean)],
      )) as (SettingsRow & { id: string; role: string; is_active: boolean })[];
      const accountOf = new Map(accounts.map((a) => [a.id, a]));
      const roleIn = this.roleCache();

      const rows = new Map<
        string,
        { account: string; issue: string; project: string; first: Date; items: QueuedChange[] }
      >();
      for (const e of events) {
        const category = eventCategory(e.kind, e.field);
        if (!category) continue;
        const project = projectOf.get(e.project_id)!;
        const to = new Set(watching.get(e.issue_id) ?? []);
        if (e.kind === 'created') {
          const lead = project.lead_id ?? project.created_by;
          if (lead) to.add(lead);
        }
        for (const id of to) {
          const account = accountOf.get(id);
          if (!account?.is_active || account.muted || id === e.actor_id) continue;
          // a new issue given to someone — for them it is «you were assigned»
          const what = e.kind === 'created' && assigneeOf.get(e.issue_id) === id ? 'assigned' : category;
          if (!enabled(account, what)) continue;
          if (!(await roleIn(account, project))) continue;
          const key = `${id}|${e.issue_id}`;
          const row = rows.get(key) ?? {
            account: id,
            issue: e.issue_id,
            project: e.project_id,
            first: e.at,
            items: [],
          };
          row.items.push({
            kind: e.kind,
            field: e.field,
            from: e.from_value,
            to: e.to_value,
            actorId: e.actor_id,
            at: new Date(e.at).toISOString(),
          });
          rows.set(key, row);
        }
      }
      for (const row of rows.values()) {
        const s = accountOf.get(row.account)!;
        await m.query(
          `INSERT INTO notification_queue (account_id, issue_id, project_id, kind, items, send_after)
           VALUES ($1, $2, $3, 'change', $4, $5)
           ON CONFLICT (account_id, issue_id, kind) WHERE sent_at IS NULL
           DO UPDATE SET items = notification_queue.items || EXCLUDED.items`,
          [
            row.account,
            row.issue,
            row.project,
            JSON.stringify(row.items),
            sendAfter(new Date(row.first), s.cadence ?? 'instant', s.quiet_nights ?? true),
          ],
        );
      }
      await m.query(`UPDATE issue_events SET queued_at = now() WHERE id = ANY($1)`, [events.map((e) => e.id)]);
      return rows.size;
    });
  }

  /** From 9:00 once a day: a letter to each assignee whose issues are due today, tomorrow or overdue. */
  private async reminders(now: Date): Promise<number> {
    if (kyivParts(now).h < MORNING_HOUR) return 0;
    const today = kyivDate(now);
    const rows = (await this.db.query(
      `SELECT i.assignee_id, i.id AS issue_id, to_char(i.due_date, 'YYYY-MM-DD') AS due
         FROM issues i
         JOIN board_columns c ON c.id = i.column_id
         JOIN projects p ON p.id = i.project_id
         JOIN accounts a ON a.id = i.assignee_id
         LEFT JOIN notification_settings s ON s.account_id = a.id
        WHERE i.resolved_at IS NULL AND c.category <> 'done' AND p.archived_at IS NULL AND a.is_active
          AND i.due_date <= $1::date + 1
          AND NOT coalesce(s.muted, false) AND coalesce((s.events ->> 'due')::boolean, true)
          AND (s.reminders_sent_for IS NULL OR s.reminders_sent_for < $1::date)
        ORDER BY i.due_date LIMIT 5000`,
      [today],
    )) as { assignee_id: string; issue_id: string; due: string }[];
    const byPerson = new Map<string, { issueId: string; due: string }[]>();
    for (const r of rows) {
      if (!byPerson.has(r.assignee_id)) byPerson.set(r.assignee_id, []);
      byPerson.get(r.assignee_id)!.push({ issueId: r.issue_id, due: r.due });
    }
    for (const [account, items] of byPerson) {
      await this.db.transaction(async (m) => {
        await m.query(
          `INSERT INTO notification_queue (account_id, kind, items, send_after) VALUES ($1, 'due', $2, now())`,
          [account, JSON.stringify(items)],
        );
        await m.query(
          `INSERT INTO notification_settings (account_id, events, reminders_sent_for) VALUES ($1, $2, $3)
           ON CONFLICT (account_id) DO UPDATE SET reminders_sent_for = EXCLUDED.reminders_sent_for`,
          [account, JSON.stringify(DEFAULT_EVENTS), today],
        );
      });
    }
    return byPerson.size;
  }

  /**
   * From 9:00 once a day: the deadline of a project — so many days before it (the days of the project, 7 and 1 by
   * default) and every morning after it while the project is not finished. To the lead and the members.
   */
  private async deadlines(now: Date): Promise<number> {
    if (kyivParts(now).h < MORNING_HOUR) return 0;
    const today = kyivDate(now);
    const projects = (await this.db.query(
      `SELECT p.id, (p.deadline_date - $1::date) AS days, ${progressSql('p.id')} AS progress
         FROM projects p
        WHERE p.archived_at IS NULL AND p.deadline_date IS NOT NULL
          AND (p.deadline_reminded_on IS NULL OR p.deadline_reminded_on < $1::date)
          AND ((p.deadline_date - $1::date) = ANY(p.remind_days) OR p.deadline_date < $1::date)
        LIMIT 500`,
      [today],
    )) as { id: string; days: number; progress: number }[];
    let queued = 0;
    for (const p of projects) {
      await this.db.transaction(async (m) => {
        await m.query(`UPDATE projects SET deadline_reminded_on = $2 WHERE id = $1`, [p.id, today]);
        if (p.days < 0 && Number(p.progress) >= 100) return;
        const people = returned<{ id: string }>(
          await m.query(
            `INSERT INTO notification_queue (account_id, project_id, kind, items, send_after)
             SELECT a.id, $1, 'deadline', jsonb_build_array(jsonb_build_object('days', $2::int, 'progress', $3::int)), now()
               FROM accounts a
               JOIN projects p ON p.id = $1
               LEFT JOIN notification_settings s ON s.account_id = a.id
              WHERE a.is_active AND a.legal_entity_id = p.legal_entity_id
                AND (a.id = coalesce(p.lead_id, p.created_by)
                     OR EXISTS (SELECT 1 FROM project_members pm
                                 WHERE pm.project_id = p.id AND pm.account_id = a.id AND pm.role = 'member'))
                AND NOT coalesce(s.muted, false) AND coalesce((s.events ->> 'due')::boolean, true)
             RETURNING account_id AS id`,
            [p.id, p.days, Number(p.progress)],
          ),
        );
        queued += people.length;
      });
    }
    return queued;
  }

  /**
   * From 9:00: the summary of a lead — on Monday for the week (or every day for the day before, if chosen).
   * The numbers are those of the dashboard, counted once here; a period without any change sends nothing.
   */
  private async digests(now: Date): Promise<number> {
    if (kyivParts(now).h < MORNING_HOUR) return 0;
    const today = kyivDate(now);
    const monday = mondayOf(now);
    const people = (await this.db.query(
      `SELECT a.id, a.role, a.legal_entity_id, a.full_name, a.email, s.digest, s.digest_sent_for,
              EXISTS (SELECT 1 FROM projects p WHERE p.legal_entity_id = a.legal_entity_id AND p.archived_at IS NULL
                        AND (p.lead_id = a.id OR (p.lead_id IS NULL AND p.created_by = a.id))) AS leads
         FROM accounts a LEFT JOIN notification_settings s ON s.account_id = a.id
        WHERE a.is_active AND a.legal_entity_id IS NOT NULL AND NOT coalesce(s.muted, false)`,
    )) as {
      id: string;
      role: string;
      legal_entity_id: string;
      full_name: string;
      email: string;
      digest: DigestCadence | null;
      digest_sent_for: string | Date | null;
      leads: boolean;
    }[];
    let count = 0;
    for (const p of people) {
      const cadence = p.digest ?? (p.leads ? 'weekly' : 'off');
      if (cadence === 'off' || (!p.leads && !MANAGER_ROLES.includes(p.role))) continue;
      const sentFor = p.digest_sent_for ? kyivDate(new Date(p.digest_sent_for)) : null;
      if (sentFor && sentFor >= (cadence === 'daily' ? today : monday)) continue;
      const user: ProjectsUser = {
        id: p.id,
        role: p.role,
        legalEntityId: p.legal_entity_id,
        fullName: p.full_name,
        email: p.email,
      } as ProjectsUser;
      const days = cadence === 'daily' ? 1 : 7;
      const view = await this.dashboard.view(user, { days }).catch(() => null);
      const mark = () =>
        this.db.query(
          `INSERT INTO notification_settings (account_id, events, digest_sent_for) VALUES ($1, $2, $3)
           ON CONFLICT (account_id) DO UPDATE SET digest_sent_for = EXCLUDED.digest_sent_for`,
          [p.id, JSON.stringify(DEFAULT_EVENTS), today],
        );
      if (!view?.projects.length) {
        await mark();
        continue;
      }
      const keys = view.projects.map((x) => x.key);
      const [{ events, created }] = (await this.db.query(
        `SELECT (SELECT count(*)::int FROM issue_events e JOIN issues i ON i.id = e.issue_id
                  WHERE i.project_id = ANY(pr.ids) AND e.at >= now() - make_interval(days => $3)) AS events,
                (SELECT count(*)::int FROM issues i
                  WHERE i.project_id = ANY(pr.ids) AND i.created_at >= now() - make_interval(days => $3)) AS created
           FROM (SELECT array_agg(id) AS ids FROM projects WHERE legal_entity_id = $1 AND key = ANY($2)) pr`,
        [p.legal_entity_id, keys, days],
      )) as { events: number; created: number }[];
      if (events > 0) {
        await this.db.query(
          `INSERT INTO notification_queue (account_id, kind, items, send_after) VALUES ($1, 'digest', $2, now())`,
          [p.id, JSON.stringify([{ days, created, view }])],
        );
        count++;
      }
      await mark();
    }
    return count;
  }

  // ── sending ────────────────────────────────────────────────────────────

  private link(path: string) {
    return `${this.env.appUrl}${path}`;
  }

  private links(account: string, extra: Partial<LetterLinks> = {}): LetterLinks & { oneClick: string } {
    const token = (t: UnsubscribeToken) => encodeURIComponent(signUnsubscribe(t, this.env.unsubscribeKey));
    const all = token({ a: account, k: 'all' });
    return {
      settings: this.link('notifications'),
      unsubscribeAll: this.link(`unsubscribe?t=${all}`),
      oneClick: this.link(`api/notifications/unsubscribe?t=${all}`),
      ...extra,
    };
  }

  /** The letters that are due: one letter per person for all their changes, a letter for each other kind. */
  private async send(): Promise<number> {
    // claim (a lease): taken rows wait 2^attempts minutes if this run fails before marking them
    const rows = returned<QueueRow>(
      await this.db.query(
        `UPDATE notification_queue q SET attempts = q.attempts + 1,
              send_after = now() + make_interval(mins => least(power(2, q.attempts)::int, 240))
        WHERE q.id IN (SELECT id FROM notification_queue WHERE sent_at IS NULL AND send_after <= now()
                        ORDER BY send_after LIMIT $1 FOR UPDATE SKIP LOCKED)
        RETURNING q.id, q.account_id, q.issue_id, q.project_id, q.kind, q.items, q.attempts`,
        [LETTERS_PER_TICK * 4],
      ),
    );
    if (!rows.length) return 0;
    const accountIds = [...new Set(rows.map((r) => r.account_id))];
    const [accounts, hourly] = await Promise.all([
      this.db.query(
        `SELECT a.id, a.email, a.full_name, a.role, a.is_active, s.muted, e.name AS company, e.industry
           FROM accounts a LEFT JOIN notification_settings s ON s.account_id = a.id
           LEFT JOIN legal_entities e ON e.id = a.legal_entity_id
          WHERE a.id = ANY($1)`,
        [accountIds],
      ) as Promise<
        {
          id: string;
          email: string;
          full_name: string;
          role: string;
          is_active: boolean;
          muted: boolean | null;
          company: string | null;
          industry: string | null;
        }[]
      >,
      this.db.query(
        `SELECT account_id, count(DISTINCT sent_at)::int AS count FROM notification_queue
          WHERE account_id = ANY($1) AND sent_at > now() - interval '1 hour' AND last_error IS NULL
          GROUP BY account_id`,
        [accountIds],
      ) as Promise<{ account_id: string; count: number }[]>,
    ]);
    const accountOf = new Map(accounts.map((a) => [a.id, a]));
    const sentLastHour = new Map(hourly.map((h) => [h.account_id, h.count]));

    // the letters: per person — the changes together, the others one by one
    const letters: { account: string; rows: QueueRow[] }[] = [];
    for (const id of accountIds) {
      const mine = rows.filter((r) => r.account_id === id);
      const changes = mine.filter((r) => r.kind === 'change');
      if (changes.length) letters.push({ account: id, rows: changes });
      for (const r of mine.filter((x) => x.kind !== 'change')) letters.push({ account: id, rows: [r] });
    }
    let sent = 0;
    for (const letter of letters) {
      const ids = letter.rows.map((r) => r.id);
      const account = accountOf.get(letter.account);
      if (!account?.is_active || account.muted || !account.email) {
        await this.finish(ids, 'skipped');
        continue;
      }
      const used = sentLastHour.get(letter.account) ?? 0;
      if (sent >= LETTERS_PER_TICK || (used >= HOURLY_CAP && letter.rows[0]!.kind !== 'digest')) {
        // later, without counting it as an attempt (the next hour gathers them into one letter)
        await this.db.query(
          `UPDATE notification_queue SET attempts = attempts - 1,
                  send_after = now() + make_interval(mins => $2) WHERE id = ANY($1)`,
          [ids, sent >= LETTERS_PER_TICK ? 1 : 30],
        );
        continue;
      }
      try {
        const built = await this.build(account, letter.rows);
        if (!built) {
          await this.finish(ids, 'nothing');
          continue;
        }
        await this.mail.send(account.email, built.letter, built.oneClick);
        await this.finish(ids, null);
        sentLastHour.set(letter.account, used + 1);
        sent++;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const attempts = Math.max(...letter.rows.map((r) => r.attempts));
        this.logger.warn(`Email not sent (attempt ${attempts}): ${message}`);
        if (attempts >= MAX_ATTEMPTS) await this.finish(ids, `failed: ${message}`);
        else
          await this.db.query(`UPDATE notification_queue SET last_error = $2 WHERE id = ANY($1)`, [
            ids,
            message.slice(0, 300),
          ]);
      }
    }
    return sent;
  }

  private async finish(ids: string[], error: string | null) {
    await this.db.query(`UPDATE notification_queue SET sent_at = now(), last_error = $2 WHERE id = ANY($1)`, [
      ids,
      error?.slice(0, 300) ?? null,
    ]);
  }

  /** The letter of the rows of one person; null — nothing to tell any more (the issues are gone, no access). */
  private async build(
    account: { id: string; role: string; company: string | null; industry?: string | null },
    rows: QueueRow[],
  ): Promise<{ letter: Letter; oneClick: string } | null> {
    const company = account.company ?? '';
    const first = rows[0]!;
    if (first.kind === 'member') {
      const [project] = (await this.db.query(`SELECT key, name FROM projects WHERE id = $1`, [first.project_id])) as {
        key: string;
        name: string;
      }[];
      if (!project) return null;
      const item = (first.items[0] ?? {}) as { actorId?: string; role?: string };
      const [actor] = (await this.db.query(`SELECT full_name FROM accounts WHERE id = $1`, [item.actorId])) as {
        full_name: string;
      }[];
      const links = this.links(account.id);
      return {
        letter: memberLetter({
          company,
          projectName: project.name,
          role: item.role ?? 'member',
          by: actor?.full_name ?? 'Керівник проєкту',
          url: this.link(`p/${encodeURIComponent(project.key)}`),
          links,
        }),
        oneClick: links.oneClick,
      };
    }
    if (first.kind === 'deadline') {
      const [project] = (await this.db.query(
        `SELECT key, name, to_char(deadline_date, 'DD.MM.YYYY') AS deadline, deadline_time FROM projects WHERE id = $1`,
        [first.project_id],
      )) as { key: string; name: string; deadline: string | null; deadline_time: string | null }[];
      if (!project?.deadline) return null;
      const item = (first.items[0] ?? {}) as { days?: number; progress?: number };
      const links = this.links(account.id);
      return {
        letter: deadlineLetter({
          company,
          projectName: project.name,
          deadline: project.deadline + (project.deadline_time ? `, ${project.deadline_time}` : ''),
          days: item.days ?? 0,
          progress: item.progress ?? 0,
          url: this.link(`p/${encodeURIComponent(project.key)}`),
          links,
        }),
        oneClick: links.oneClick,
      };
    }
    if (first.kind === 'due') {
      const items = first.items as { issueId: string; due: string }[];
      const issues = (await this.db.query(
        `SELECT i.id, p.key, i.number, i.title, to_char(i.due_date, 'YYYY-MM-DD') AS due,
                ((now() AT TIME ZONE 'Europe/Kyiv')::date - i.due_date)::int AS late
           FROM issues i JOIN projects p ON p.id = i.project_id
          WHERE i.id = ANY($1) AND i.resolved_at IS NULL ORDER BY i.due_date`,
        [items.map((i) => i.issueId)],
      )) as { id: string; key: string; number: number; title: string; due: string; late: number }[];
      if (!issues.length) return null;
      const links = this.links(account.id);
      const due: DueItem[] = issues.map((i) => ({
        key: issueKey(i.key, i.number),
        title: i.title,
        url: this.link(`i/${encodeURIComponent(issueKey(i.key, i.number))}`),
        due: i.due,
        late: i.late,
      }));
      return { letter: dueLetter({ company, items: due, links }), oneClick: links.oneClick };
    }
    if (first.kind === 'digest') {
      const item = first.items[0] as {
        days: number;
        created: number;
        view: Parameters<typeof digestLetter>[0]['view'];
      };
      const digestToken = encodeURIComponent(signUnsubscribe({ a: account.id, k: 'digest' }, this.env.unsubscribeKey));
      const links = this.links(account.id, { noDigest: this.link(`unsubscribe?t=${digestToken}`) });
      const end = new Date();
      const period =
        item.days === 1
          ? `за добу до ${end.toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv' })}`
          : `за тиждень до ${end.toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv' })}`;
      return {
        letter: digestLetter({
          company,
          view: item.view,
          created: item.created,
          period,
          dashboardUrl: this.link('dashboard'),
          attention: item.view.attention.map(alertLine),
          links,
        }),
        oneClick: links.oneClick,
      };
    }

    // the changes of the issues the person watches
    const issueIds = rows.map((r) => r.issue_id).filter((id): id is string => !!id);
    const issues = (await this.db.query(
      `SELECT i.id, i.number, i.title, p.key, p.name, p.id AS project_id, p.lead_id, p.created_by
         FROM issues i JOIN projects p ON p.id = i.project_id WHERE i.id = ANY($1)`,
      [issueIds],
    )) as {
      id: string;
      number: number;
      title: string;
      key: string;
      name: string;
      project_id: string;
      lead_id: string | null;
      created_by: string | null;
    }[];
    const actorIds = new Set<string>();
    const blocks: (LetterIssue & { issueId: string })[] = [];
    for (const row of rows) {
      const issue = issues.find((i) => i.id === row.issue_id);
      if (!issue) continue;
      // removed from the project since — no letter about it
      const role = await this.access.roleIn(
        { id: account.id, role: account.role },
        { id: issue.project_id, leadId: issue.lead_id, createdBy: issue.created_by },
      );
      if (!role) continue;
      const lines = mergeChanges(
        (row.items as QueuedChange[]).slice(-CHANGES_PER_ISSUE),
        vocabularyOf(account.industry),
      );
      if (!lines.length) continue;
      for (const l of lines) if (l.actorId) actorIds.add(l.actorId);
      const key = issueKey(issue.key, issue.number);
      blocks.push({
        issueId: issue.id,
        key,
        title: issue.title,
        url: this.link(`i/${encodeURIComponent(key)}`),
        projectName: issue.name,
        lines,
      });
    }
    if (!blocks.length) return null;
    const names = new Map(
      (
        (await this.db.query(`SELECT id, full_name FROM accounts WHERE id = ANY($1)`, [[...actorIds]])) as {
          id: string;
          full_name: string;
        }[]
      ).map((a) => [a.id, a.full_name]),
    );
    const shown = blocks.slice(0, ISSUES_PER_LETTER);
    const one = blocks.length === 1 ? blocks[0]! : null;
    const unwatch = one
      ? {
          key: one.key,
          url: this.link(
            `unsubscribe?t=${encodeURIComponent(signUnsubscribe({ a: account.id, k: 'issue', i: one.issueId }, this.env.unsubscribeKey))}`,
          ),
        }
      : undefined;
    const links = this.links(account.id, unwatch ? { unwatch } : {});
    const subject = one
      ? issueSubject(one.key, one.lines)
      : `Зміни в ${blocks.length} задачах: ${blocks
          .slice(0, 3)
          .map((b) => b.key)
          .join(', ')}${blocks.length > 3 ? '…' : ''}`;
    return {
      letter: changesLetter({
        company,
        issues: shown,
        more: blocks.length - shown.length,
        names,
        me: account.id,
        links,
        subject,
      }),
      oneClick: links.oneClick,
    };
  }
}
