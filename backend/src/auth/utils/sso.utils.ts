import { createLocalJWKSet, createRemoteJWKSet, jwtVerify, type JSONWebKeySet, type JWTVerifyGetKey } from 'jose';
import {
  SESSION_ALGORITHM,
  SESSION_ISSUER,
  SSO_TICKET_TYPE,
  type SsoTicketClaims,
} from '../../platform/contracts/session.js';
import { JWKS_CACHE_MS, MODULE_BASE, THIS_MODULE } from '../auth.constants.js';

let keys: { from: JSONWebKeySet | string; get: JWTVerifyGetKey } | null = null;

/**
 * The keys a ticket is checked with: the key pinned in the settings of this module (PORTAL_TICKET_JWKS) — always in
 * production; locally without it — fetched from the portal (PORTAL_JWKS_URL).
 */
export function ticketKeys(env: { portalTicketJwks: JSONWebKeySet | null; portalJwksUrl: string }): JWTVerifyGetKey {
  const from = env.portalTicketJwks ?? env.portalJwksUrl;
  if (keys?.from !== from) {
    const get =
      typeof from === 'string'
        ? createRemoteJWKSet(new URL(from), { cacheMaxAge: JWKS_CACHE_MS, timeoutDuration: 5000 })
        : createLocalJWKSet(from);
    keys = { from, get };
  }
  return keys.get;
}

/** The claims of a valid ticket of the portal for this module (signature, issuer, audience, type, expiry). */
export async function verifyTicket(ticket: string, getKey: JWTVerifyGetKey): Promise<SsoTicketClaims> {
  const { payload } = await jwtVerify(ticket, getKey, {
    algorithms: [SESSION_ALGORITHM],
    issuer: SESSION_ISSUER,
    audience: THIS_MODULE,
    requiredClaims: ['exp', 'jti', 'sub'],
  });
  const claims = payload as unknown as SsoTicketClaims;
  if (claims.typ !== SSO_TICKET_TYPE) throw new Error('не квиток входу');
  if (!claims.email) throw new Error('квиток без email');
  return claims;
}

/** Only a page of this module — never another site or another module. */
export function nextInModule(next: string | null | undefined): string {
  return typeof next === 'string' && next.startsWith(MODULE_BASE) && !next.includes('//') && !next.includes('\\')
    ? next
    : MODULE_BASE;
}
