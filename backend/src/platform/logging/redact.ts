/**
 * Everything a server writes to its log goes through here: the log is read by more people (and kept longer) than
 * the database, so personal data and secrets never reach it — even when a message was written carelessly.
 */

const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
/** Secrets in a query string or a form: ?token=…, ticket=…, password=… */
const SECRET_PARAM = /\b(token|ticket|code|password|secret|key|signature|sig)=([^&\s"']+)/gi;
const BEARER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/g;
/** A JWT anywhere in a text (a session, a ticket). */
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
/** РНОКПП (10 digits) and longer digit runs (card, account numbers); dates and short codes are kept. */
const LONG_DIGITS = /(?<![\d.-])\d{10,19}(?![\d.-])/g;
/** IBAN (UA + 27 characters). */
const IBAN = /\bUA\d{2}[0-9A-Z]{25}\b/g;
/** A password in a connection string: postgres://user:password@host */
const URL_PASSWORD = /(\b[a-z][a-z0-9+.-]*:\/\/[^:/\s@]+:)[^@\s/]+@/gi;

export function redact(text: string): string {
  return text
    .replace(URL_PASSWORD, '$1***@')
    .replace(JWT, '[jwt]')
    .replace(BEARER, '$1 ***')
    .replace(SECRET_PARAM, '$1=***')
    .replace(EMAIL, '$1***@$2')
    .replace(IBAN, 'UA**[iban]')
    .replace(LONG_DIGITS, (d) => `${'*'.repeat(d.length - 2)}${d.slice(-2)}`);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The path of a request without values: a matched route is logged by its template (/api/employees/:id); an unmatched
 * one — with every segment that may carry a value (ids, numbers, codes, tokens, names) replaced. The query is dropped.
 */
export function safePath(path: string): string {
  const bare = path.split(/[?#]/)[0] ?? '';
  return (
    bare
      .split('/')
      .map((s) => {
        if (!s) return s;
        let segment = s;
        try {
          segment = decodeURIComponent(s);
        } catch {
          return ':x';
        }
        if (UUID.test(segment)) return ':id';
        if (/^\d+$/.test(segment)) return ':n';
        // words of a route are short lowercase latin; anything else may be a value
        return /^[a-z][a-z0-9-]{0,31}$/.test(segment) || /^\.well-known$/.test(segment) ? segment : ':x';
      })
      .join('/') || '/'
  );
}
