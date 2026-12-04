import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { UiToastService } from '@mr/ui';
import type { OfferStatus, TermsDocument } from '../../shared/interfaces/billing.interface';
import { BillingApiService } from '../../shared/services/billing-api.service';
import { BillingStateService } from '../../shared/services/billing-state.service';
import { SessionService } from '../../shared/services/session.service';
import { WorkspaceService } from '../../shared/services/workspace.service';
import { TermsComponent } from './terms.component';

// a fictional company and its head
const TERMS: TermsDocument = {
  version: '2026-12-03',
  title: 'Договір публічної оферти',
  intro: 'Вступ.',
  sections: [{ title: '1. Терміни', paragraphs: ['Система — вебзастосунок.'] }],
  seller: {} as TermsDocument['seller'],
};
const status = (o: Partial<OfferStatus> = {}): OfferStatus => ({
  version: '2026-12-03',
  required: true,
  signed: false,
  signedAt: null,
  signerName: '',
  headName: '',
  head: { name: '', position: '', address: '' },
  entityName: 'ТОВ «Вигадана»',
  canSign: true,
  widget: { enabled: false, scriptUrl: '', frameUrl: '' },
  ...o,
});

describe('TermsComponent — оферта', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let session: {
    user: ReturnType<typeof signal>;
    refresh: ReturnType<typeof vi.fn>;
    logout: () => void;
  };

  async function setup(st: OfferStatus) {
    api = {
      terms: vi.fn(async () => TERMS),
      offerStatus: vi.fn(async () => st),
      offerDocument: vi.fn(async () => ({ id: 'd1', fileName: 'oferta.txt', content: btoa('x') })),
      signOffer: vi.fn(async () => status({ signed: true })),
    };
    session = {
      user: signal({
        id: 'u1',
        role: 'DIRECTOR',
        fullName: 'Вигадана Олена Тестівна',
        termsAccepted: false,
      }),
      refresh: vi.fn(async () => ({ termsAccepted: true })),
      logout: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: BillingApiService, useValue: api },
        { provide: SessionService, useValue: session },
        { provide: WorkspaceService, useValue: { load: vi.fn(async () => undefined) } },
        { provide: BillingStateService, useValue: { load: vi.fn(async () => null) } },
        { provide: UiToastService, useValue: { error: vi.fn(), success: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(TermsComponent);
    await fixture.whenStable();
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('керівник: текст оферти, заява з ним самим → документ на підпис → підписано, модуль відкрито', async () => {
    const { fixture, el } = await setup(status());
    expect(el.textContent).toContain('Договір публічної оферти');
    const name = el.querySelector<HTMLInputElement>('#offer-head')!;
    expect(name.value).toBe('Вигадана Олена Тестівна');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(api['offerDocument']).toHaveBeenCalledWith({
      name: 'Вигадана Олена Тестівна',
      position: 'Директор',
      address: '',
    });
    expect(el.textContent).toContain('Підпис КЕП керівника');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await (
      fixture.componentInstance as unknown as { onSigned: (s: string) => Promise<void> }
    ).onSigned('MIIB');
    expect(api['signOffer']).toHaveBeenCalledWith('d1', 'MIIB');
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('без ПІБ керівника заяву не сформовано', async () => {
    const { fixture, el } = await setup(
      status({ head: { name: 'Олена', position: '', address: '' } }),
    );
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(api['offerDocument']).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Вкажіть прізвище, ім’я та по батькові керівника');
  });

  it('інші люди компанії чекають на підпис керівника', async () => {
    const { el } = await setup(status({ canSign: false, headName: 'Директор Олена Вигадана' }));
    expect(el.textContent).toContain('Очікується підпис керівника');
    expect(el.textContent).toContain('Директор Олена Вигадана');
    expect(el.querySelector('form')).toBeNull();
  });

  it('підписано — хто й коли', async () => {
    const { el } = await setup(
      status({
        signed: true,
        signerName: 'Вигадана Олена Тестівна',
        signedAt: '2026-12-04T10:00:00Z',
      }),
    );
    expect(el.textContent).toContain('Оферту підписано КЕП');
    expect(el.textContent).toContain('04.12.2026');
  });
});
