/**
 * LOCAL ONLY — an own account of this module with a known password, for development on a local database:
 *
 *   npm run dev:account -- <email> <пароль> [ЄДРПОУ] [назва компанії…]
 *   npm run dev:account -- <email> <пароль> ADMIN          — the main administrator (any company, everything)
 *   … --name="Прізвище Ім'я"                            — the person's full name (otherwise a sample one)
 *
 * Creates (or resets) the head of a company (the role of signing up): active, unlocked, the password set now, the code from the
 * phone cleared — the first sign-in sets it up again. A company missing here is added (ЄДРПОУ 40000011 by default).
 * Refuses to run in production (NODE_ENV=production or Cloud Run) — there accounts appear only by signing up.
 */
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { ADMIN_ROLE, BCRYPT_ROUNDS, SIGNUP_ROLE } from './auth.constants.js';
import { Account } from './entities/account.entity.js';
import { LegalEntity } from './entities/legal-entity.entity.js';
import { passwordProblems } from './utils/password.utils.js';
import { kyivToday } from '../billing/utils/billing.utils.js';
import { normalizeEmail } from '../access/utils/access.utils.js';
import dataSource from '../database/data-source.js';

const fail = (text: string): never => {
  console.error(text);
  process.exit(1);
};

if (process.env['NODE_ENV'] === 'production' || process.env['K_SERVICE']) {
  fail('dev:account is for a local database only; in production accounts appear only by signing up');
}

const args = process.argv.slice(2);
const nameArg = args.find((a) => a.startsWith('--name='));
const fullName = nameArg?.slice('--name='.length).trim() ?? '';
const [emailRaw = '', password = '', third = '40000011', ...nameWords] = args.filter((a) => a !== nameArg);
const asAdmin = third.toUpperCase() === ADMIN_ROLE;
const edrpou = asAdmin ? '40000011' : third;
const email = normalizeEmail(emailRaw);
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) {
  fail('Usage: npm run dev:account -- <email> <password> [EDRPOU] [company name…]  |  <email> <password> ADMIN');
}
const problems = passwordProblems(password, email);
if (problems.length) fail(`Password: needs ${problems.join(', ')}`);
if (!/^\d{8,10}$/.test(edrpou)) fail('EDRPOU — 8 digits (individual tax number — 10)');

await dataSource.initialize();
try {
  // the main administrator has no company of his own — none is added for him (the stage keeps only real ones)
  const entities = dataSource.getRepository(LegalEntity);
  let entity = asAdmin ? null : await entities.findOneBy({ edrpou });
  if (!asAdmin && !entity) {
    const name = nameWords.join(' ').trim() || 'ТОВ «Вигадана компанія»';
    entity = await entities.save(
      entities.create({ edrpou, name, source: 'self', billingRequired: true, billingSince: kyivToday() }),
    );
  }

  const accounts = dataSource.getRepository(Account);
  const existing = await accounts.createQueryBuilder('a').where('lower(a.email) = :email', { email }).getOne();
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const reset = {
    passwordHash,
    passwordChangedAt: new Date(),
    mustChangePassword: false,
    failedCount: 0,
    lockedUntil: null,
    mfaSecret: null,
    mfaEnabledAt: null,
    mfaLastStep: null,
    mfaFailedCount: 0,
    mfaRecovery: [],
    isActive: true,
  };
  if (existing) {
    await accounts.update(existing.id, {
      ...reset,
      // the main administrator stays one (no company of his own); a person without a company becomes its head
      role: asAdmin || existing.role === ADMIN_ROLE ? ADMIN_ROLE : existing.legalEntityId ? existing.role : SIGNUP_ROLE,
      legalEntityId:
        asAdmin || existing.role === ADMIN_ROLE ? existing.legalEntityId : (existing.legalEntityId ?? entity!.id),
      ...(fullName ? { fullName } : {}),
      sessionVersion: existing.sessionVersion + 1,
    });
    console.log(
      `✓ ${email}: password updated, sign-in unlocked, the authenticator code is set up at the first sign-in`,
    );
  } else {
    await accounts.save(
      accounts.create({
        id: randomUUID(),
        portalUserId: null,
        email,
        fullName: fullName || (asAdmin ? 'Головний адміністратор' : 'Олена Коваль'),
        role: asAdmin ? ADMIN_ROLE : SIGNUP_ROLE,
        legalEntityId: asAdmin ? null : entity!.id,
        ...reset,
      }),
    );
    console.log(
      `✓ ${email} (${asAdmin ? ADMIN_ROLE : `${SIGNUP_ROLE}, ${entity!.name}`}) — sign in at /login, then set up the authenticator code`,
    );
  }
} finally {
  await dataSource.destroy();
}
