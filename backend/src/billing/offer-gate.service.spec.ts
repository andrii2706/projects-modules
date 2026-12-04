import type { Repository } from 'typeorm';
import type { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { loadEnv } from '../config/env.js';
import type { KepVerifierService } from '../kep/kep-verifier.service.js';
import { OfferGateService } from './offer-gate.service.js';
import { TERMS_VERSION } from './terms.constants.js';

const user = { role: 'HR', legalEntityId: 'le1' };

function gate(selfPaying: boolean, scope: 'all' | 'self', kepOn = true, offerVersion: string | null = null) {
  const findOne = vi.fn(async () => ({ id: 'le1', offerVersion, billingRequired: selfPaying }));
  const entities = { findOne } as unknown as Repository<LegalEntity>;
  const service = new OfferGateService(entities, { available: kepOn } as KepVerifierService);
  Object.assign(service as unknown as { env: object }, { env: { ...loadEnv({}), offerRequiredFor: scope } });
  return { service, findOne };
}

describe('чи вимагати оферту', () => {
  it('без перевірки КЕП оферта не вимагається', async () => {
    expect(await gate(true, 'all', false).service.accepted(user)).toBe(true);
  });

  it('головний адміністратор і людина без компанії — ніколи', async () => {
    const { service } = gate(true, 'all');
    expect(await service.accepted({ role: 'ADMIN', legalEntityId: 'le1' })).toBe(true);
    expect(await service.accepted({ role: 'DIRECTOR', legalEntityId: null })).toBe(true);
  });

  it('OFFER_REQUIRED_FOR=self: компанія, що платить через портал, працює як раніше', async () => {
    expect(await gate(false, 'self').service.accepted(user)).toBe(true);
  });

  it('OFFER_REQUIRED_FOR=self: компанія, що платить за модуль сама, має підписати оферту', async () => {
    expect(await gate(true, 'self').service.accepted(user)).toBe(false);
  });

  it('OFFER_REQUIRED_FOR=all: підписати мають усі компанії; стара редакція — ще раз', async () => {
    expect(await gate(false, 'all').service.accepted(user)).toBe(false);
    expect(await gate(false, 'all', true, '2020-01-01').service.accepted(user)).toBe(false);
    expect(await gate(false, 'all', true, TERMS_VERSION).service.accepted(user)).toBe(true);
  });

  it('відповідь пам’ятається хвилину; після підпису — забувається', async () => {
    const { service, findOne } = gate(true, 'all');
    await service.accepted(user);
    await service.accepted(user);
    expect(findOne).toHaveBeenCalledTimes(1);
    service.forget('le1');
    await service.accepted(user);
    expect(findOne).toHaveBeenCalledTimes(2);
  });
});
