/**
 * Invitations from the command line — the first head of a company (nobody can invite him in the module yet) and the
 * main administrator of the platform (his support accesses go through his account of this module):
 *
 *   npm run access:invite -- <email> <ENTITY_ADMIN|DIRECTOR|HR> <ЄДРПОУ> [назва компанії…]
 *   npm run access:invite -- <email> ADMIN
 *
 * The person then opens the module from the portal with this email — the account appears at that first entrance.
 * A company missing here is added (its name is needed then).
 */
import { ADMIN_ROLE } from '../auth/auth.constants.js';
import { AccessInvitation } from '../auth/entities/access-invitation.entity.js';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import dataSource from '../database/data-source.js';
import { invitationExpiry, isCompanyRole, normalizeEmail } from './utils/access.utils.js';

const [emailRaw = '', role = '', edrpou = '', ...nameWords] = process.argv.slice(2);
const email = normalizeEmail(emailRaw);
const fail = (text: string) => {
  console.error(text);
  process.exit(1);
};

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !(role === ADMIN_ROLE || isCompanyRole(role))) {
  fail('Usage: npm run access:invite -- <email> <ENTITY_ADMIN|DIRECTOR|HR> <EDRPOU> [name…]  |  <email> ADMIN');
}
if (role !== ADMIN_ROLE && !/^\d{8,10}$/.test(edrpou)) fail('EDRPOU — 8 digits (individual tax number — 10)');

await dataSource.initialize();
try {
  let legalEntityId: string | null = null;
  if (role !== ADMIN_ROLE) {
    const entities = dataSource.getRepository(LegalEntity);
    let entity = await entities.findOneBy({ edrpou });
    if (!entity) {
      const name = nameWords.join(' ').trim();
      if (!name) fail(`Company ${edrpou} is not here yet — add its name after the EDRPOU`);
      entity = await entities.save(entities.create({ edrpou, name }));
    }
    legalEntityId = entity.id;
  }
  const invitations = dataSource.getRepository(AccessInvitation);
  const saved = await invitations.save(
    invitations.create({ email, role, legalEntityId, invitedBy: null, expiresAt: invitationExpiry() }),
  );
  console.log(`✓ Invitation ${email} (${role}) — valid until ${saved.expiresAt.toISOString().slice(0, 10)}`);
} finally {
  await dataSource.destroy();
}
