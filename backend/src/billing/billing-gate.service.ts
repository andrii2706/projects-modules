import { Global, Injectable, Module } from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { loadEnv } from '../config/env.js';
import type { BillingGate } from '../shared/interfaces/billing.interface.js';
import { GATE_CACHE_MS } from './billing.constants.js';
import { BillingSubscription } from './entities/billing-subscription.entity.js';
import { gateOf, kyivToday, subscriptionState } from './utils/billing.utils.js';
import { OfferGateService } from './offer-gate.service.js';

/**
 * Asked by the guard on every request of a company: may it work — a company that pays this module itself must
 * have a plan and be paid (or in its free period). The answer is kept for a minute; a change here forgets it.
 */
@Injectable()
export class BillingGateService {
  private readonly cache = new Map<string, { gate: BillingGate; at: number }>();
  private readonly enforce = loadEnv().enforcePayment;

  constructor(
    @InjectRepository(LegalEntity) private readonly entities: Repository<LegalEntity>,
    @InjectRepository(BillingSubscription) private readonly subs: Repository<BillingSubscription>,
  ) {}

  /** Locally (not production) nothing is closed — the page «Оплата» only shows the state. */
  async gate(legalEntityId: string | null): Promise<BillingGate> {
    if (!this.enforce || !legalEntityId) return 'OK';
    return this.state(legalEntityId);
  }

  /** The answer regardless of the local switch (the page «Оплата» and the sign-in show it). */
  async state(legalEntityId: string): Promise<BillingGate> {
    const hit = this.cache.get(legalEntityId);
    if (hit && Date.now() - hit.at < GATE_CACHE_MS) return hit.gate;
    const entity = await this.entities.findOne({
      where: { id: legalEntityId },
      select: { id: true, billingRequired: true },
    });
    let gate: BillingGate = 'OK';
    if (entity?.billingRequired) {
      gate = gateOf(subscriptionState(await this.subs.findOneBy({ legalEntityId }), kyivToday()));
    }
    this.cache.set(legalEntityId, { gate, at: Date.now() });
    return gate;
  }

  get enforced(): boolean {
    return this.enforce;
  }

  forget(legalEntityId: string | null) {
    if (legalEntityId) this.cache.delete(legalEntityId);
  }
}

/** Global: the guard of every route asks it (the payment and the offer). */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([LegalEntity, BillingSubscription])],
  providers: [BillingGateService, OfferGateService],
  exports: [BillingGateService, OfferGateService],
})
export class BillingGateModule {}
