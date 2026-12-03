import type { StatementRow } from '../../shared/interfaces/billing.interface.js';

/**
 * The bank statements the module reads — without the API of a particular bank:
 *  - 1C — «1CClientBankExchange», the exchange file every Ukrainian bank exports for the accounting programs
 *    (the keys in Russian or Ukrainian, Windows-1251 or UTF-8);
 *  - CSV — a table with a header row (the columns are found by their names: «Дата», «Сума» / «Кредит»,
 *    «ЄДРПОУ», «Призначення платежу» …).
 * Only the payments are returned; which of them came to the account of the seller decides the caller.
 */
export function parseStatement(content: Buffer): { format: '1c' | 'csv'; rows: StatementRow[] } {
  const text = decode(content);
  if (/^\s*1CClientBankExchange/.test(text)) return { format: '1c', rows: parse1c(text) };
  return { format: 'csv', rows: parseCsv(text) };
}

/** UTF-8 when it is valid UTF-8, otherwise Windows-1251 (the usual encoding of the bank exports). */
export function decode(content: Buffer): string {
  const body = content[0] === 0xef && content[1] === 0xbb && content[2] === 0xbf ? content.subarray(3) : content;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(body);
  } catch {
    return new TextDecoder('windows-1251').decode(body);
  }
}

/** «1 190,50», «1190.50», «-1 190,50» → a number; '' → NaN. */
export function amountOf(raw: string): number {
  const clean = raw.replace(/[\s ']/g, '').replace(/[₴a-zа-яі]+$/i, '');
  if (!clean) return Number.NaN;
  // «1.190,50» — the dot groups the thousands, the comma is the decimal one
  const normal = /,\d{1,2}$/.test(clean) ? clean.replace(/\./g, '').replace(',', '.') : clean.replace(/,/g, '');
  return Number(normal);
}

/** «26.11.2026», «26.11.2026 14:05», «2026-11-26» → 2026-11-26; anything else — ''. */
export function dayOf(raw: string): string {
  const ua = /^(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(raw.trim());
  if (ua) return `${ua[3]}-${ua[2]!.padStart(2, '0')}-${ua[1]!.padStart(2, '0')}`;
  const isoDay = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
  return isoDay ? `${isoDay[1]}-${isoDay[2]}-${isoDay[3]}` : '';
}

const onlyDigits = (v: string) => v.replace(/\D/g, '');
const ibanOf = (v: string) => v.replace(/\s/g, '').toUpperCase();

// ── 1CClientBankExchange ─────────────────────────────────────────────────────────────────────────────────

/** The keys of a document in the exchange file: Russian (the format) and Ukrainian (some banks). */
const KEYS_1C = {
  number: ['Номер'],
  date: ['ДатаПоступило', 'ДатаНадходження', 'Дата'],
  amount: ['Сумма', 'Сума'],
  payerName: ['Плательщик1', 'Плательщик', 'Платник1', 'Платник'],
  payerCode: ['ПлательщикИНН', 'ПлательщикОКПО', 'ПлательщикКод', 'ПлатникКод', 'ПлатникЄДРПОУ', 'ПлатникІПН'],
  payerIban: ['ПлательщикСчет', 'ПлательщикРасчСчет', 'ПлатникРахунок'],
  recipientIban: ['ПолучательСчет', 'ПолучательРасчСчет', 'ОтримувачРахунок'],
  recipientCode: ['ПолучательИНН', 'ПолучательОКПО', 'ПолучательКод', 'ОтримувачКод', 'ОтримувачЄДРПОУ'],
  purpose: ['НазначениеПлатежа', 'ПризначенняПлатежу'],
} as const;

function parse1c(text: string): StatementRow[] {
  const rows: StatementRow[] = [];
  let doc: Map<string, string> | null = null;
  for (const line of text.split(/\r\n|\r|\n/)) {
    const [key = '', ...rest] = line.split('=');
    const value = rest.join('=').trim();
    if (key === 'СекцияДокумент' || key === 'СекціяДокумент') doc = new Map();
    else if (key === 'КонецДокумента' || key === 'КінецьДокумента') {
      if (doc) rows.push(rowOf1c(doc));
      doc = null;
    } else if (doc && key) {
      const k = key.trim();
      // a long purpose comes in several lines: НазначениеПлатежа1, НазначениеПлатежа2 …
      const part = /^(НазначениеПлатежа|ПризначенняПлатежу)\d+$/.exec(k);
      if (part) doc.set(part[1]!, [doc.get(part[1]!), value].filter(Boolean).join(' '));
      else doc.set(k, value);
    }
  }
  return rows.filter((r) => r.bookedOn && Number.isFinite(r.amount) && r.amount > 0);
}

function rowOf1c(doc: Map<string, string>): StatementRow {
  const get = (keys: readonly string[]) => keys.map((k) => doc.get(k)).find((v) => v) ?? '';
  return {
    bookedOn: dayOf(get(KEYS_1C.date)),
    amount: amountOf(get(KEYS_1C.amount)),
    payerName: get(KEYS_1C.payerName),
    payerCode: onlyDigits(get(KEYS_1C.payerCode)),
    payerIban: ibanOf(get(KEYS_1C.payerIban)),
    recipientIban: ibanOf(get(KEYS_1C.recipientIban)),
    recipientCode: onlyDigits(get(KEYS_1C.recipientCode)),
    purpose: get(KEYS_1C.purpose),
    docNumber: get(KEYS_1C.number),
  };
}

// ── CSV ────────────────────────────────────────────────────────────────────────────────────────────────

/** The columns by the names banks give them (compared in lower case, without spaces and punctuation). */
const CSV_COLUMNS: Record<keyof StatementRow | 'credit' | 'debit', string[]> = {
  bookedOn: ['дата', 'датаоперації', 'датапроводки', 'датадокумента', 'date'],
  amount: ['сума', 'сумагрн', 'сумаоперації', 'amount', 'sum'],
  credit: ['кредит', 'надходження', 'сумакредит', 'credit', 'зарахування'],
  debit: ['дебет', 'списання', 'сумадебет', 'debit'],
  payerName: [
    'контрагент',
    'платник',
    'найменуванняконтрагента',
    'назваконтрагента',
    'кореспондент',
    'counterparty',
    'payer',
  ],
  payerCode: ['єдрпоу', 'єдрпоуконтрагента', 'кодконтрагента', 'єдрпоуплатника', 'іпн', 'кодєдрпоу', 'edrpou', 'code'],
  payerIban: ['рахунокконтрагента', 'ibanконтрагента', 'рахунокплатника', 'iban', 'рахунок', 'account'],
  recipientIban: ['рахунокотримувача', 'нашрахунок', 'власнийрахунок'],
  recipientCode: ['єдрпоуотримувача'],
  purpose: ['призначення', 'призначенняплатежу', 'опис', 'деталі', 'purpose', 'description', 'details'],
  docNumber: ['номердокумента', 'номер', 'документ', 'document', 'reference'],
};

const headerKey = (h: string) => h.toLowerCase().replace(/[\s_.,№#()"'-]/g, '');

/** The cells of one table (RFC 4180: quotes, a quote inside as "", line breaks inside quotes). */
export function csvCells(text: string, delimiter: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && !cell) quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim())) out.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) out.push(row);
  return out;
}

function parseCsv(text: string): StatementRow[] {
  const firstLine = text.split(/\r?\n/).find((l) => l.trim()) ?? '';
  const delimiter = [';', '\t', ','].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0]!;
  const cells = csvCells(text, delimiter);
  // the header — the first row that names a date and an amount (banks put a title or the account above it)
  const headerAt = cells.findIndex((r) => {
    const keys = r.map(headerKey);
    return (
      keys.some((k) => CSV_COLUMNS.bookedOn.includes(k)) &&
      keys.some((k) => CSV_COLUMNS.amount.includes(k) || CSV_COLUMNS.credit.includes(k))
    );
  });
  if (headerAt === -1) throw new Error('У таблиці не знайдено колонок «Дата» і «Сума» (або «Кредит»)');
  const header = cells[headerAt]!.map(headerKey);
  const col = (name: keyof typeof CSV_COLUMNS) => header.findIndex((h) => CSV_COLUMNS[name].includes(h));
  const at = Object.fromEntries(Object.keys(CSV_COLUMNS).map((k) => [k, col(k as keyof typeof CSV_COLUMNS)]));
  const cell = (r: string[], k: string) => (at[k]! >= 0 ? (r[at[k]!] ?? '').trim() : '');
  const rows: StatementRow[] = [];
  for (const r of cells.slice(headerAt + 1)) {
    // a separate «Кредит» is the incoming money; one signed «Сума» — positive is incoming
    const credit = amountOf(cell(r, 'credit'));
    const amount = Number.isFinite(credit) ? credit : amountOf(cell(r, 'amount'));
    const row: StatementRow = {
      bookedOn: dayOf(cell(r, 'bookedOn')),
      amount,
      payerName: cell(r, 'payerName'),
      payerCode: onlyDigits(cell(r, 'payerCode')),
      payerIban: ibanOf(cell(r, 'payerIban')),
      recipientIban: ibanOf(cell(r, 'recipientIban')),
      recipientCode: onlyDigits(cell(r, 'recipientCode')),
      purpose: cell(r, 'purpose'),
      docNumber: cell(r, 'docNumber'),
    };
    if (row.bookedOn && Number.isFinite(row.amount) && row.amount > 0) rows.push(row);
  }
  return rows;
}
