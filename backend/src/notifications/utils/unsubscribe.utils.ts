import { createHmac, timingSafeEqual } from 'node:crypto';

/** What a link «Відписатися» turns off: all the letters, the letters of one issue, the summary of a lead. */
export interface UnsubscribeToken {
  /** The account. */
  a: string;
  k: 'all' | 'issue' | 'digest';
  /** The issue (k = issue). */
  i?: string;
}

const b64 = (buf: Buffer) => buf.toString('base64url');

/** A signed token of a link of a letter: the link works without signing in, and cannot be made for another person. */
export function signUnsubscribe(token: UnsubscribeToken, key: Buffer): string {
  const body = Buffer.from(JSON.stringify(token));
  return `${b64(body)}.${b64(createHmac('sha256', key).update(body).digest())}`;
}

/** The token if the signature is right and the shape fits; null otherwise. */
export function readUnsubscribe(raw: string, key: Buffer): UnsubscribeToken | null {
  const [body, sig] = (raw ?? '').split('.');
  if (!body || !sig || body.length > 400) return null;
  const data = Buffer.from(body, 'base64url');
  const want = createHmac('sha256', key).update(data).digest();
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const t = JSON.parse(data.toString('utf8')) as UnsubscribeToken;
    const uuid = /^[0-9a-f-]{36}$/i;
    if (typeof t.a !== 'string' || !uuid.test(t.a) || !['all', 'issue', 'digest'].includes(t.k)) return null;
    if (t.k === 'issue' && (typeof t.i !== 'string' || !uuid.test(t.i))) return null;
    return t;
  } catch {
    return null;
  }
}
