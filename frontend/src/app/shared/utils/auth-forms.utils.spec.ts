import {
  companyCodeProblem,
  emailProblem,
  isLinkToken,
  nameProblem,
  newPasswordProblem,
} from './auth-forms.utils';

describe('auth forms', () => {
  it('email', () => {
    expect(emailProblem('')).toBe('Вкажіть email');
    expect(emailProblem('x@y')).toMatch(/формат/);
    expect(emailProblem(' head@example.com ')).toBe('');
  });

  it('a new password: length, letters and digits, not the email, the same twice', () => {
    expect(newPasswordProblem('short1', 'short1')).toMatch(/12/);
    expect(newPasswordProblem('onlyletterslong', 'onlyletterslong')).toMatch(/літери/);
    expect(
      newPasswordProblem('olena-2026-secret', 'olena-2026-secret', 'olena@example.com'),
    ).toMatch(/email/);
    expect(newPasswordProblem('Vyhadanyi-2026', 'Vyhadanyi-2027')).toMatch(/не збігаються/);
    expect(newPasswordProblem('Vyhadanyi-2026', 'Vyhadanyi-2026')).toBe('');
  });

  it('the code of the company, the name, the token of a link', () => {
    expect(companyCodeProblem('1234567')).toMatch(/8 цифр/);
    expect(companyCodeProblem('12345678')).toBe('');
    expect(companyCodeProblem('1234567890')).toBe('');
    expect(nameProblem(' ', 'назву')).toBe('Вкажіть назву');
    expect(isLinkToken('a'.repeat(43))).toBe(true);
    expect(isLinkToken('a'.repeat(42))).toBe(false);
    expect(isLinkToken("x'; drop")).toBe(false);
  });
});
