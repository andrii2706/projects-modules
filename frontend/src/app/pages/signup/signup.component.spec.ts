import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { SignupAnswer } from '../../shared/interfaces/auth.interface';
import { ModuleAuthService } from '../../shared/services/module-auth.service';
import { SignupComponent } from './signup.component';

// a fictional company and its head
const FORM = {
  companyName: 'ТОВ «Вигадана»',
  edrpou: '40000001',
  fullName: 'Олена Вигадана',
  email: 'head@example.com',
  password: 'Vyhadanyi-parol-2026',
};

describe('SignupComponent — реєстрація компанії', () => {
  async function setup(answer: SignupAnswer) {
    const auth = { signup: vi.fn(async () => answer) };
    TestBed.configureTestingModule({
      imports: [SignupComponent],
      providers: [provideRouter([]), { provide: ModuleAuthService, useValue: auth }],
    });
    const fixture = TestBed.createComponent(SignupComponent);
    const c = fixture.componentInstance as unknown as Record<
      string,
      { set: (v: string) => void }
    > & {
      submit: (e: Event) => Promise<void>;
      sent: () => string;
    };
    c['companyName']!.set(FORM.companyName);
    c['edrpou']!.set(FORM.edrpou);
    c['fullName']!.set(FORM.fullName);
    c['email']!.set(FORM.email);
    c['password']!.set(FORM.password);
    c['repeat']!.set(FORM.password);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await c.submit(new Event('submit'));
    return { c, auth, navigate };
  }

  it('з листом — показує «Перевірте пошту»', async () => {
    const { c, navigate } = await setup({ message: 'Ми надіслали лист.' });
    expect(c.sent()).toBe('Ми надіслали лист.');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('stage без пошти — одразу на перший вхід з email', async () => {
    const { c, auth, navigate } = await setup({
      message: 'Компанію зареєстровано.',
      confirmed: true,
      email: FORM.email,
    });
    expect(auth.signup).toHaveBeenCalledWith(FORM);
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { registered: 1, email: FORM.email },
    });
    expect(c.sent()).toBe('');
  });
});
