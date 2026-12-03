import { createHash, randomBytes } from 'node:crypto';
import { PASSWORD_MIN_LENGTH } from '../auth.constants.js';

/** What a new password lacks (the same policy as the portal and «Військовий облік»); empty — good. */
export function passwordProblems(password: string, email?: string): string[] {
  const problems: string[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) problems.push(`щонайменше ${PASSWORD_MIN_LENGTH} символів`);
  if (!/\p{L}/u.test(password)) problems.push('хоча б одна літера');
  if (!/\d/.test(password)) problems.push('хоча б одна цифра');
  if (/^(.)\1+$/.test(password)) problems.push('не однакові символи');
  const local = email?.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && password.toLowerCase().includes(local)) problems.push('без частини email');
  return problems;
}

/** A one-time token of a letter: the link carries the token, the database — only its hash. */
export function newLinkToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: tokenHash(token) };
}

export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

/** A token of a link as it may come: 43 characters of base64url; anything else is not looked up. */
export const isLinkToken = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v);
