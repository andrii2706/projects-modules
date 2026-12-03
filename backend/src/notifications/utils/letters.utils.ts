import type { DashboardView } from '../../shared/interfaces/dashboard.interface.js';
import type { ChangeLine } from './notify.utils.js';

/** A letter ready for the mail server. */
export interface Letter {
  subject: string;
  html: string;
  text: string;
}

/** A file of a letter (the PDF of an invoice). */
export interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

/** The links at the bottom of a letter. */
export interface LetterLinks {
  settings: string;
  unsubscribeAll: string;
  /** «Не стежити за ПВ-6» (a letter about one issue). */
  unwatch?: { key: string; url: string };
  /** «Вимкнути підсумок» (the summary of a lead). */
  noDigest?: string;
}

export interface LetterIssue {
  key: string;
  title: string;
  url: string;
  projectName: string;
  lines: ChangeLine[];
}

const BRAND = '#8a4b1c';
const INK = '#1b1f17';
const MUTED = '#5d6356';
const LINE = '#f0efe9';

/** The text of a person or of the database inside HTML — never as markup. */
export function esc(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 14:21 (and the date when it is not today) — Kyiv time. */
export function timeText(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const day = (d: Date) => d.toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv' });
  const time = at.toLocaleTimeString('uk-UA', { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit' });
  return day(at) === day(now) ? time : `${day(at)}, ${time}`;
}

function button(url: string, label: string): string {
  return `<a href="${esc(url)}" style="display:inline-block;margin-top:18px;padding:11px 18px;border-radius:10px;background:${BRAND};color:#ffffff;text-decoration:none;font-size:14px;font-weight:600">${esc(label)}</a>`;
}

/** The frame of every letter: the name of the module and the company, the body, why it came and how to stop it. */
function layout(company: string, body: string, why: string, links: LetterLinks): string {
  const extra = [
    links.unwatch
      ? `<a href="${esc(links.unwatch.url)}" style="color:${BRAND}">Не стежити за ${esc(links.unwatch.key)}</a>`
      : '',
    links.noDigest ? `<a href="${esc(links.noDigest)}" style="color:${BRAND}">Вимкнути підсумок</a>` : '',
  ].filter(Boolean);
  const footer = [
    `<a href="${esc(links.settings)}" style="color:${BRAND}">Налаштувати сповіщення</a>`,
    ...extra,
    `<a href="${esc(links.unsubscribeAll)}" style="color:${BRAND}">Відписатися від усіх листів</a>`,
  ].join(' · ');
  return `<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:24px 0;background:#f4f3ee;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:${INK}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e4e3dc;border-radius:12px">
<tr><td style="padding:18px 28px;border-bottom:1px solid ${LINE}"><b style="font-size:14px">Керування проєктами</b><span style="float:right;font-size:12px;color:${MUTED}">${esc(company)}</span></td></tr>
<tr><td style="padding:24px 28px">${body}</td></tr>
<tr><td style="padding:16px 28px;background:#fbfbf9;border-top:1px solid ${LINE};border-radius:0 0 12px 12px;font-size:12px;line-height:1.6;color:${MUTED}">${esc(why)}<br>${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

function textFooter(why: string, links: LetterLinks): string {
  return [
    '',
    '—',
    why,
    `Налаштувати сповіщення: ${links.settings}`,
    links.unwatch ? `Не стежити за ${links.unwatch.key}: ${links.unwatch.url}` : '',
    links.noDigest ? `Вимкнути підсумок: ${links.noDigest}` : '',
    `Відписатися від усіх листів: ${links.unsubscribeAll}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function changeRows(lines: readonly ChangeLine[], names: ReadonlyMap<string, string>, me: string): string {
  return lines
    .map((l) => {
      const who = l.actorId ? (l.actorId === me ? 'ви' : (names.get(l.actorId) ?? 'колега')) : '';
      const from = l.from !== null ? `<s style="color:${MUTED}">${esc(l.from)}</s> → ` : '';
      return `<tr><td style="padding:9px 12px 9px 0;width:110px;vertical-align:top;font-size:13px;color:${MUTED};border-top:1px solid ${LINE}">${esc(l.label)}</td><td style="padding:9px 0;font-size:14px;border-top:1px solid ${LINE}">${from}<b>${esc(l.to)}</b><br><span style="font-size:12px;color:${MUTED}">${esc(who)}${who ? ', ' : ''}${esc(timeText(l.at))}</span></td></tr>`;
    })
    .join('');
}

function changeText(lines: readonly ChangeLine[], names: ReadonlyMap<string, string>, me: string): string {
  return lines
    .map((l) => {
      const who = l.actorId ? (l.actorId === me ? 'ви' : (names.get(l.actorId) ?? 'колега')) : '';
      return `  ${l.label}: ${l.from !== null ? `${l.from} → ` : ''}${l.to} (${who ? `${who}, ` : ''}${timeText(l.at)})`;
    })
    .join('\n');
}

/**
 * The letter about the changes of the issues a person watches: one issue — its changes and «Відкрити задачу»;
 * several (the changes of an hour, a mass action) — a list by issues. No texts of comments or descriptions.
 */
export function changesLetter(input: {
  company: string;
  issues: readonly LetterIssue[];
  more: number;
  names: ReadonlyMap<string, string>;
  me: string;
  links: LetterLinks;
  subject: string;
}): Letter {
  const { issues, names, me, links } = input;
  const why = 'Ви отримали лист, бо стежите за цими задачами: ви їх виконавець, автор або коментували.';
  const total = issues.reduce((n, i) => n + i.lines.length, 0);
  const one = issues.length === 1 && !input.more;
  const head = one
    ? `<p style="margin:0;font-size:13px;color:${MUTED}">${esc(issues[0]!.projectName)} · ${esc(issues[0]!.key)}</p>
       <p style="margin:6px 0 0;font-size:20px;font-weight:600;line-height:1.3">${esc(issues[0]!.title)}</p>`
    : `<p style="margin:0;font-size:13px;color:${MUTED}">${total} змін у ${issues.length + input.more} задачах</p>`;
  const blocks = issues
    .map((i) =>
      one
        ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;border-collapse:collapse">${changeRows(i.lines, names, me)}</table>${button(i.url, 'Відкрити задачу')}`
        : `<div style="margin-top:18px"><a href="${esc(i.url)}" style="font-size:15px;font-weight:600;color:${INK};text-decoration:none">${esc(i.key)} · ${esc(i.title)}</a><br><span style="font-size:12px;color:${MUTED}">${esc(i.projectName)}</span><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:6px;border-collapse:collapse">${changeRows(i.lines, names, me)}</table></div>`,
    )
    .join('');
  const tail = input.more
    ? `<p style="margin:16px 0 0;font-size:13px;color:${MUTED}">І ще ${input.more} задач — дивіться в застосунку.</p>`
    : '';
  const text = [
    ...issues.map((i) => `${i.key} · ${i.title} (${i.projectName})\n${changeText(i.lines, names, me)}\n${i.url}`),
    input.more ? `І ще ${input.more} задач — дивіться в застосунку.` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  return {
    subject: input.subject,
    html: layout(input.company, head + blocks + tail, why, links),
    text: text + textFooter(why, links),
  };
}

/** «Вас додано до проєкту». */
export function memberLetter(input: {
  company: string;
  projectName: string;
  role: string;
  by: string;
  url: string;
  links: LetterLinks;
}): Letter {
  const role =
    input.role === 'viewer' ? 'спостерігачем — бачите задачі й коментуєте' : 'учасником — працюєте із задачами';
  const why = 'Ви отримали лист, бо вас додали до проєкту.';
  const body = `<p style="margin:0;font-size:20px;font-weight:600">Вас додано до проєкту «${esc(input.projectName)}»</p>
    <p style="margin:8px 0 0;font-size:14px;line-height:1.5;color:${MUTED}">${esc(input.by)} додав(ла) вас ${esc(role)}.</p>${button(input.url, 'Відкрити проєкт')}`;
  return {
    subject: `Вас додано до проєкту «${input.projectName}»`,
    html: layout(input.company, body, why, input.links),
    text: `Вас додано до проєкту «${input.projectName}»: ${input.by} додав(ла) вас ${role}.\n${input.url}${textFooter(why, input.links)}`,
  };
}

export interface DueItem {
  key: string;
  title: string;
  url: string;
  due: string;
  /** Days past the due date; 0 — today, -1 — tomorrow. */
  late: number;
}

/** The morning reminder of the due dates of a person's issues. */
export function dueLetter(input: { company: string; items: readonly DueItem[]; links: LetterLinks }): Letter {
  const late = input.items.filter((i) => i.late > 0).length;
  const soon = input.items.length - late;
  const parts = [soon ? `${soon} на сьогодні-завтра` : '', late ? `${late} прострочено` : ''].filter(Boolean);
  const subject = `Терміни задач: ${parts.join(', ')}`;
  const when = (i: DueItem) =>
    i.late > 0 ? `прострочена на ${i.late} дн.` : i.late === 0 ? 'термін сьогодні' : 'термін завтра';
  const rows = input.items
    .map(
      (i) =>
        `<tr><td style="padding:9px 0;border-top:1px solid ${LINE}"><a href="${esc(i.url)}" style="color:${INK};text-decoration:none;font-weight:600">${esc(i.key)}</a> ${esc(i.title)}<br><span style="font-size:12px;color:${i.late > 0 ? '#b42318' : MUTED}">${esc(when(i))}</span></td></tr>`,
    )
    .join('');
  const why = 'Ви отримали лист, бо ці задачі призначено вам.';
  return {
    subject,
    html: layout(
      input.company,
      `<p style="margin:0;font-size:20px;font-weight:600">${esc(subject)}</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;border-collapse:collapse">${rows}</table>`,
      why,
      input.links,
    ),
    text: `${subject}\n\n${input.items.map((i) => `${i.key} ${i.title} — ${when(i)}\n${i.url}`).join('\n')}${textFooter(why, input.links)}`,
  };
}

const plural = (n: number, forms: [string, string, string]) => {
  const m10 = n % 10;
  const m100 = n % 100;
  const form =
    m10 === 1 && m100 !== 11 ? forms[0] : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? forms[1] : forms[2];
  return `${n} ${form}`;
};

/** The summary of the projects a person leads: the numbers, the projects by stages, the people, what needs attention. */
export function digestLetter(input: {
  company: string;
  view: DashboardView;
  created: number;
  period: string;
  dashboardUrl: string;
  attention: string[];
  links: LetterLinks;
}): Letter {
  const { view } = input;
  const k = view.kpi;
  const delta = k.done - k.donePrev;
  const headline = `Завершено ${plural(k.done, ['задачу', 'задачі', 'задач'])}${delta ? `, на ${Math.abs(delta)} ${delta > 0 ? 'більше' : 'менше'}, ніж перед тим` : ''}`;
  const cell = (label: string, value: string, sub: string, color = INK) =>
    `<td style="padding:12px 14px;border:1px solid ${LINE};vertical-align:top;width:25%"><span style="font-size:12px;color:${MUTED}">${esc(label)}</span><br><b style="font-size:22px;color:${color}">${esc(value)}</b><br><span style="font-size:11px;color:${MUTED}">${esc(sub)}</span></td>`;
  const cycle = k.cycleDays === null ? '—' : `${k.cycleDays.toFixed(1).replace('.', ',')} дн`;
  const kpis = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;border-collapse:collapse"><tr>${cell('Завершено', String(k.done), `було ${k.donePrev}`, '#2f7a3b')}${cell('Створено', String(input.created), 'нових задач')}${cell('Прострочено', String(k.overdue), 'зараз', k.overdue ? '#b42318' : INK)}${cell('Час виконання', cycle, 'медіана')}</tr></table>`;
  const colors: Record<string, string> = { todo: '#cfcdc4', progress: BRAND, done: '#2f7a3b' };
  const projects = view.projects
    .map((p) => {
      const bar = p.stages
        .filter((s) => s.count)
        .map(
          (s) =>
            `<td style="width:${((s.count / Math.max(1, p.total)) * 100).toFixed(1)}%;height:10px;background:${colors[s.category]};padding:0;border-right:2px solid #ffffff"></td>`,
        )
        .join('');
      const legend = p.stages.map((s) => `${esc(s.name)} ${s.count}`).join(' · ');
      const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
      return `<tr><td style="padding:12px 12px 12px 0;border-top:1px solid ${LINE};vertical-align:top;width:170px"><b style="font-size:14px">${esc(p.name)}</b><br><span style="font-size:12px;color:${MUTED}">${esc(p.key)} · ${pct}% готово</span></td><td style="padding:14px 0 12px;border-top:1px solid ${LINE}">${bar ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>${bar}</tr></table>` : ''}<span style="font-size:12px;color:${MUTED}">${legend}</span></td></tr>`;
    })
    .join('');
  const th = `padding:6px 0;text-align:right;font-size:11px;color:${MUTED}`;
  const people = view.people
    .map((person) => {
      let todo = 0;
      let work = 0;
      for (const p of view.projects) {
        const row = person.byProject[p.key];
        if (!row) continue;
        p.stages.forEach((s, i) => {
          if (s.category === 'todo') todo += row[i] ?? 0;
          if (s.category === 'progress') work += row[i] ?? 0;
        });
      }
      const td = `padding:8px 0;border-top:1px solid ${LINE};text-align:right;font-size:13px`;
      return `<tr><td style="padding:8px 0;border-top:1px solid ${LINE};font-size:13px">${esc(person.fullName)}</td><td style="${td}">${todo}</td><td style="${td}">${work}</td><td style="${td};color:#2f7a3b;font-weight:600">${person.done}</td><td style="${td};color:${person.overdue ? '#b42318' : MUTED}">${person.overdue}</td></tr>`;
    })
    .join('');
  const attention = input.attention.length
    ? `<p style="margin:20px 0 6px;font-size:15px;font-weight:600">Потребує уваги</p><ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.7">${input.attention.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`
    : '';
  const body = `<p style="margin:0;font-size:13px;color:${MUTED}">Ваші проєкти · ${esc(input.period)}</p>
<p style="margin:6px 0 0;font-size:22px;font-weight:600">${esc(headline)}</p>${kpis}
<p style="margin:22px 0 4px;font-size:15px;font-weight:600">Проєкти за стадіями</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${projects}</table>
${people ? `<p style="margin:20px 0 4px;font-size:15px;font-weight:600">Люди</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td style="padding:6px 0;font-size:11px;color:${MUTED}">Виконавець</td><td style="${th}">Не почато</td><td style="${th}">У роботі</td><td style="${th}">Завершено</td><td style="${th}">Простроч.</td></tr>${people}</table>` : ''}
${attention}${button(input.dashboardUrl, 'Відкрити дашборд')}`;
  const why = 'Ви отримали підсумок, бо керуєте цими проєктами.';
  const subject = `Ваші проєкти, ${input.period}: завершено ${k.done}, прострочено ${k.overdue}`;
  const text = [
    `${headline} (${input.period})`,
    `Завершено ${k.done} (було ${k.donePrev}) · створено ${input.created} · прострочено ${k.overdue} · час виконання ${cycle}`,
    '',
    ...view.projects.map((p) => `${p.name} (${p.key}): ${p.stages.map((s) => `${s.name} ${s.count}`).join(', ')}`),
    ...(input.attention.length ? ['', 'Потребує уваги:', ...input.attention.map((a) => `• ${a}`)] : []),
    '',
    `Дашборд: ${input.dashboardUrl}`,
  ].join('\n');
  return { subject, html: layout(input.company, body, why, input.links), text: text + textFooter(why, input.links) };
}

/** The reminder of the deadline of a project: so many days before, or every morning after it while unfinished. */
export function deadlineLetter(input: {
  company: string;
  projectName: string;
  /** «19.12.2026, 18:00» */
  deadline: string;
  /** Days left; negative — overdue so many days. */
  days: number;
  progress: number;
  url: string;
  links: LetterLinks;
}): Letter {
  const when =
    input.days > 1
      ? `через ${input.days} дн.`
      : input.days === 1
        ? 'завтра'
        : input.days === 0
          ? 'сьогодні'
          : `прострочено на ${-input.days} дн.`;
  const subject =
    input.days < 0
      ? `Дедлайн проєкту «${input.projectName}» прострочено`
      : `Дедлайн проєкту «${input.projectName}» — ${when}`;
  const why = 'Ви отримали лист, бо працюєте в цьому проєкті.';
  const color = input.days < 0 ? '#b42318' : MUTED;
  const body = `<p style="margin:0;font-size:20px;font-weight:600">${esc(subject)}</p>
    <p style="margin:8px 0 0;font-size:14px;line-height:1.5;color:${color}">Дедлайн: ${esc(input.deadline)} · ${esc(when)}</p>
    <p style="margin:4px 0 0;font-size:14px;line-height:1.5;color:${MUTED}">Готово: ${input.progress}%</p>${button(input.url, 'Відкрити проєкт')}`;
  return {
    subject,
    html: layout(input.company, body, why, input.links),
    text: `${subject}\nДедлайн: ${input.deadline} · ${when}\nГотово: ${input.progress}%\n${input.url}${textFooter(why, input.links)}`,
  };
}
