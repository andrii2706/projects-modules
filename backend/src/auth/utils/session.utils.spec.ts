import { sessionHolds } from './session.utils.js';

describe('a session of the module holds while', () => {
  const claims = { sub: 'a', ent: 'e1', role: 'HR', sst: 1 };
  const account = { isActive: true, role: 'HR', legalEntityId: 'e1' };

  it('the account is on and still in the same company', () => {
    expect(sessionHolds(claims, account)).toBe(true);
    expect(sessionHolds(claims, { ...account, isActive: false })).toBe(false);
    expect(sessionHolds(claims, { ...account, legalEntityId: 'e2' })).toBe(false);
    expect(sessionHolds(null, account)).toBe(false);
  });

  it('the main administrator signed in here: any company he chose, or none yet', () => {
    const admin = { isActive: true, role: 'ADMIN', legalEntityId: null };
    expect(sessionHolds({ ...claims, role: 'ADMIN' }, admin)).toBe(true);
    expect(sessionHolds({ ...claims, role: 'ADMIN', ent: null }, admin)).toBe(true);
    expect(sessionHolds({ ...claims, role: 'ADMIN' }, { ...admin, isActive: false })).toBe(false);
    // a person of a company never gets another one by the claims
    expect(sessionHolds({ ...claims, ent: 'e2' }, account)).toBe(false);
  });

  it('a support access: only the main administrator, only with a company named in it', () => {
    const sup = { reason: 'Звернення №42 про списки', until: 2_000_000_000 };
    const admin = { isActive: true, role: 'ADMIN', legalEntityId: null };
    expect(sessionHolds({ ...claims, sup }, admin)).toBe(true);
    expect(sessionHolds({ ...claims, sup }, account)).toBe(false);
    expect(sessionHolds({ ...claims, ent: null, sup }, admin)).toBe(false);
  });
});
