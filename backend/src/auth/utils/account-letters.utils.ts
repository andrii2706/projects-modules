import { esc, type Letter } from '../../notifications/utils/letters.utils.js';

const BRAND = '#8a4b1c';
const INK = '#1b1f17';
const MUTED = '#5d6356';

/** The roles as the letters name them. */
const ROLE_TEXT: Record<string, string> = {
  ENTITY_ADMIN: 'керівника юрособи',
  DIRECTOR: 'директора',
  HR: 'кадровика',
};

/**
 * A letter of the account: a title, a few lines, one button with the link and the same link as text (a mail
 * client may hide the button). Why it came — at the bottom; never a password, a code or anything of the work.
 */
export function accountLetter(
  subject: string,
  lines: string[],
  action: { url: string; label: string } | null,
  why: string,
) {
  const body = lines.map((l) => `<p style="margin:10px 0 0;font-size:14px;line-height:1.55">${esc(l)}</p>`).join('');
  const button = action
    ? `<a href="${esc(action.url)}" style="display:inline-block;margin-top:18px;padding:11px 18px;border-radius:10px;background:${BRAND};color:#ffffff;text-decoration:none;font-size:14px;font-weight:600">${esc(action.label)}</a>
       <p style="margin:14px 0 0;font-size:12px;color:${MUTED};word-break:break-all">${esc(action.url)}</p>`
    : '';
  const html = `<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:24px 0;background:#f4f3ee;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:${INK}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border:1px solid #e4e3dc;border-radius:12px">
<tr><td style="padding:18px 28px;border-bottom:1px solid #f0efe9"><b style="font-size:14px">Керування проєктами</b></td></tr>
<tr><td style="padding:22px 28px"><p style="margin:0;font-size:20px;font-weight:600">${esc(subject)}</p>${body}${button}</td></tr>
<tr><td style="padding:14px 28px;background:#fbfbf9;border-top:1px solid #f0efe9;border-radius:0 0 12px 12px;font-size:12px;line-height:1.6;color:${MUTED}">${esc(why)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [subject, '', ...lines, ...(action ? ['', `${action.label}: ${action.url}`] : []), '', '—', why].join(
    '\n',
  );
  return { subject, html, text } satisfies Letter;
}

const NOT_YOU = 'Якщо це були не ви — просто не відкривайте посилання, нічого не зміниться.';

export function signupLetter(url: string, hours: number): Letter {
  return accountLetter(
    'Підтвердіть реєстрацію',
    [
      'Ви зареєстрували компанію в «Керуванні проєктами». Підтвердіть email — і компанія та ваш обліковий запис будуть створені.',
      `Посилання діє ${hours} год.`,
    ],
    { url, label: 'Підтвердити реєстрацію' },
    `Ви отримали лист, бо цей email вказали під час реєстрації. ${NOT_YOU}`,
  );
}

/** A sign-up with an email that already has an account: the same answer on the page, the explanation only here. */
export function alreadyRegisteredLetter(loginUrl: string, forgotUrl: string): Letter {
  return accountLetter(
    'Обліковий запис уже існує',
    [
      'Хтось намагався зареєструвати компанію з цим email, але він уже має обліковий запис у «Керуванні проєктами».',
      `Увійдіть: ${loginUrl}. Не пам’ятаєте пароль — задайте новий: ${forgotUrl}.`,
    ],
    null,
    `Ви отримали лист, бо цей email вказали під час реєстрації. ${NOT_YOU}`,
  );
}

/** The company is here already: a second head does not register it again — its head invites him. */
export function companyTakenLetter(edrpou: string): Letter {
  return accountLetter(
    'Компанія вже зареєстрована',
    [
      `Компанія з кодом ${edrpou} уже працює в «Керуванні проєктами». Попросіть її керівника запросити вас у розділі «Доступ».`,
    ],
    null,
    `Ви отримали лист, бо цей email вказали під час реєстрації. ${NOT_YOU}`,
  );
}

export function resetLetter(url: string, minutes: number): Letter {
  return accountLetter(
    'Новий пароль',
    ['Щоб задати новий пароль, перейдіть за посиланням.', `Посилання діє ${minutes} хв і лише один раз.`],
    { url, label: 'Задати новий пароль' },
    `Ви отримали лист, бо на сторінці входу попросили новий пароль. ${NOT_YOU}`,
  );
}

export function inviteLetter(input: { company: string; by: string; role: string; url: string; days: number }): Letter {
  return accountLetter(
    `Запрошення до «Керування проєктами»`,
    [
      `${input.by} запрошує вас до компанії «${input.company}» у ролі ${ROLE_TEXT[input.role] ?? input.role}.`,
      `Задайте пароль за посиланням — і входьте. Запрошення діє ${input.days} днів.`,
    ],
    { url: input.url, label: 'Прийняти запрошення' },
    'Ви отримали лист, бо вас запросили до компанії. Не чекали запрошення — просто не відкривайте посилання.',
  );
}
