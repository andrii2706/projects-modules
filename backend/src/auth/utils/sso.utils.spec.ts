import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet } from 'jose';
import { nextInModule, ticketKeys, verifyTicket } from './sso.utils.js';

async function ticket(over: Record<string, unknown> = {}, aud = 'projects') {
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'ES256' };
  const token = await new SignJWT({
    typ: 'sso',
    email: 'hr@example.com',
    name: 'Олена',
    role: 'HR',
    company: null,
    next: '/projects/',
    ...over,
  })
    .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
    .setSubject('11111111-1111-4111-8111-111111111111')
    .setIssuer('mr-identity')
    .setAudience(aud)
    .setJti('t-1')
    .setExpirationTime('60s')
    .sign(privateKey);
  return { token, keys: createLocalJWKSet({ keys: [jwk] }) };
}

describe('SSO ticket', () => {
  it('a ticket of the portal for this module passes', async () => {
    const { token, keys } = await ticket();
    await expect(verifyTicket(token, keys)).resolves.toMatchObject({ email: 'hr@example.com', role: 'HR' });
  });

  it('a ticket for another module or of another type is refused', async () => {
    const other = await ticket({}, 'oblik');
    await expect(verifyTicket(other.token, other.keys)).rejects.toThrow();
    const session = await ticket({ typ: 'session' });
    await expect(verifyTicket(session.token, session.keys)).rejects.toThrow(/не квиток/);
  });

  it('the pinned key of the settings wins; a ticket of another key is refused', async () => {
    const { token } = await ticket();
    const other = await generateKeyPair('ES256');
    const pinned = { keys: [{ ...(await exportJWK(other.publicKey)), kid: 'k1', alg: 'ES256' }] };
    // the same kid, another key (a hacked portal) — refused
    await expect(
      verifyTicket(token, ticketKeys({ portalTicketJwks: pinned, portalJwksUrl: 'http://x/' })),
    ).rejects.toThrow();
  });

  it('after the sign-in — only a page of this module', () => {
    expect(nextInModule('/projects/board/PV')).toBe('/projects/board/PV');
    expect(nextInModule('/oblik/')).toBe('/projects/');
    expect(nextInModule('https://evil.example/projects/')).toBe('/projects/');
    expect(nextInModule('/projects//evil.example')).toBe('/projects/');
  });
});
