import type { AuditService } from '../audit/audit.service.js';
import type { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import type { KepVerifierService } from '../kep/kep-verifier.service.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import type { BillingService } from './billing.service.js';
import type { OfferSignature } from './entities/offer-signature.entity.js';
import { OfferGateService } from './offer-gate.service.js';
import { OfferService } from './offer.service.js';
import { TERMS_VERSION } from './terms.constants.js';

// fictional company and people only
const HEAD: ProjectsUser = {
  id: 'u-head',
  email: 'boss@example.com',
  fullName: 'Вигадана Олена Тестівна',
  role: 'DIRECTOR',
  legalEntityId: 'le1',
};
const SIGNER = {
  fullName: 'ВИГАДАНА ОЛЕНА ТЕСТІВНА',
  drfoMasked: '••••••1234',
  edrpou: '',
  issuer: 'Тестовий КНЕДП',
  serial: '01',
  signedAt: null,
};
const FORM = { headName: 'Вигадана Олена Тестівна', headPosition: 'Директор', address: 'м. Умовне, вул. Тестова, 1' };

/** In-memory repositories: just what the service asks of them. */
function repo<T extends { id: string }>(rows: T[], create?: () => Partial<T>) {
  const match = (row: T, where: Partial<T>) =>
    Object.entries(where).every(([k, v]) => (row as Record<string, unknown>)[k] === v);
  let n = 0;
  return {
    rows,
    findOneBy: async (where: Partial<T>) => rows.find((r) => match(r, where)) ?? null,
    findOne: async ({ where }: { where: Partial<T> }) => rows.find((r) => match(r, where)) ?? null,
    create: (v: Partial<T>) => ({ ...create?.(), ...v }) as T,
    save: async (v: T) => {
      const row = { ...v, id: v.id ?? `00000000-0000-4000-8000-00000000000${++n}`, createdAt: new Date() };
      rows.push(row);
      return row;
    },
    update: async (id: string, patch: Partial<T>) => {
      Object.assign(
        rows.find((r) => r.id === id)!,
        patch,
      );
    },
  };
}

let entities: ReturnType<typeof repo<LegalEntity>>;
let signatures: ReturnType<typeof repo<OfferSignature>>;
let kep: { available: boolean; verify: ReturnType<typeof vi.fn> };
let audit: { record: ReturnType<typeof vi.fn> };
let service: OfferService;

beforeEach(() => {
  entities = repo<LegalEntity>([
    {
      id: 'le1',
      edrpou: '40000099',
      name: 'ТОВ «Вигадана компанія»',
      billingRequired: true,
      offerVersion: null,
      offerSignedAt: null,
      headName: '',
      headPosition: '',
      address: '',
    } as unknown as LegalEntity,
  ]);
  signatures = repo<OfferSignature>([], () => ({ status: 'PENDING', signerName: '' }) as Partial<OfferSignature>);
  kep = {
    available: true,
    verify: vi.fn(async () => ({ signer: SIGNER, level: 'QUALIFIED', der: Buffer.from('p7s') })),
  };
  audit = { record: vi.fn(async () => undefined) };
  const gate = new OfferGateService(entities as never, kep as unknown as KepVerifierService);
  const billing = {
    terms: async () => ({ version: TERMS_VERSION, title: 'Оферта', intro: 'Вступ', sections: [], seller: {} }),
  } as unknown as BillingService;
  service = new OfferService(
    signatures as never,
    entities as never,
    billing,
    kep as unknown as KepVerifierService,
    gate,
    audit as unknown as AuditService,
  );
});

describe('OfferService', () => {
  it('статус до підпису: потрібно, не підписано, керівник може підписати', async () => {
    expect(await service.status(HEAD)).toMatchObject({
      version: TERMS_VERSION,
      required: true,
      signed: false,
      canSign: true,
      entityName: 'ТОВ «Вигадана компанія»',
    });
    expect((await service.status({ ...HEAD, role: 'HR' })).canSign).toBe(false);
  });

  it('заява з керівником → підпис керівника → підписано, підпис збережено, у журналі OFFER_SIGNED', async () => {
    const doc = await service.document(HEAD, FORM, null);
    const text = Buffer.from(doc.content, 'base64').toString();
    expect(text).toContain('В особі керівника: Директор Вигадана Олена Тестівна');
    expect(text).toContain('Код за ЄДРПОУ: 40000099');
    expect(doc.fileName).toBe(`oferta-40000099-${TERMS_VERSION}.txt`);
    expect(entities.rows[0]!.headName).toBe(FORM.headName);
    expect(audit.record).toHaveBeenCalledWith(HEAD, 'COMPANY_HEAD', 'legal_entity', 'le1', expect.any(Array), null);

    const st = await service.sign(HEAD, doc.id, Buffer.from('sig').toString('base64'), null);
    expect(st).toMatchObject({ signed: true, signerName: SIGNER.fullName });
    expect(signatures.rows[0]).toMatchObject({ status: 'SIGNED', signature: Buffer.from('p7s'), signedBy: HEAD.id });
    expect(entities.rows[0]!.offerVersion).toBe(TERMS_VERSION);
    expect(audit.record).toHaveBeenCalledWith(
      HEAD,
      'OFFER_SIGNED',
      'legal_entity',
      'le1',
      ['offerVersion'],
      null,
      TERMS_VERSION,
    );
    // the same statement again — already signed, nothing checked twice
    expect((await service.sign(HEAD, doc.id, 'eA==', null)).signed).toBe(true);
    expect(kep.verify).toHaveBeenCalledTimes(1);
  });

  it('«Олена ВИГАДАНА» як у документах теж годиться', async () => {
    const doc = await service.document(HEAD, { ...FORM, headName: 'Олена ВИГАДАНА' }, null);
    expect((await service.sign(HEAD, doc.id, 'eA==', null)).signed).toBe(true);
  });

  it('підписав не керівник чи ключ іншої організації — пояснення', async () => {
    const doc = await service.document(HEAD, FORM, null);
    kep.verify.mockResolvedValueOnce({
      signer: { ...SIGNER, fullName: 'Інша Особа Тестова' },
      level: 'QUALIFIED',
      der: Buffer.from('x'),
    });
    await expect(service.sign(HEAD, doc.id, 'eA==', null)).rejects.toThrow('Оферту підписує керівник');
    kep.verify.mockResolvedValueOnce({
      signer: { ...SIGNER, edrpou: '99999999' },
      level: 'QUALIFIED',
      der: Buffer.from('x'),
    });
    await expect(service.sign(HEAD, doc.id, 'eA==', null)).rejects.toThrow('іншій організації');
    expect(entities.rows[0]!.offerVersion).toBeNull();
  });

  it('не керівник і сервісний доступ не підписують; стара редакція — сформувати знову', async () => {
    await expect(service.document({ ...HEAD, role: 'HR' }, FORM, null)).rejects.toThrow('підписує її керівник');
    await expect(
      service.document({ ...HEAD, support: { reason: 'Звернення №1 тестове', until: 1 } }, FORM, null),
    ).rejects.toThrow('підписує її керівник');
    const doc = await service.document(HEAD, FORM, null);
    signatures.rows[0]!.termsVersion = 'old';
    await expect(service.sign(HEAD, doc.id, 'eA==', null)).rejects.toThrow('Оферта оновилася');
    await expect(service.sign(HEAD, 'nope', 'eA==', null)).rejects.toThrow('Документ не знайдено');
    await expect(service.document({ ...HEAD, legalEntityId: null }, FORM, null)).rejects.toThrow(
      'Компанію не знайдено',
    );
  });
});
