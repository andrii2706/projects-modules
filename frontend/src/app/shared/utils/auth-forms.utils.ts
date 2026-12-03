import { COMPANY_CODE, PASSWORD_MIN } from '../constants/projects.constants';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emailProblem(email: string): string {
  const v = email.trim();
  if (!v) return 'Вкажіть email';
  return EMAIL.test(v) ? '' : 'Вкажіть email у форматі name@company.ua';
}

/** The quick checks of a new password in the form (the API checks the whole rule). */
export function newPasswordProblem(password: string, repeat: string, email = ''): string {
  if (password.length < PASSWORD_MIN) return `Пароль — щонайменше ${PASSWORD_MIN} символів`;
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) return 'Потрібні і літери, і цифри';
  const local = email.split('@')[0]?.toLowerCase() ?? '';
  if (local.length >= 4 && password.toLowerCase().includes(local))
    return 'Без частини email у паролі';
  return password === repeat ? '' : 'Паролі не збігаються';
}

export function companyCodeProblem(code: string): string {
  const v = code.trim();
  if (!v) return 'Вкажіть код ЄДРПОУ';
  return COMPANY_CODE.test(v) ? '' : 'Код — 8 цифр ЄДРПОУ або 10 цифр РНОКПП підприємця';
}

export const nameProblem = (name: string, what: string) =>
  name.trim().length >= 2 ? '' : `Вкажіть ${what}`;

/** ?token= of a letter link: 43 characters of base64url; anything else is not sent to the API. */
export const isLinkToken = (v: string | null | undefined): v is string =>
  !!v && /^[A-Za-z0-9_-]{43}$/.test(v);
