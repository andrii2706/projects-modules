import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { loadEnv } from '../config/env.js';
import { KepVerifierService } from '../kep/kep-verifier.service.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import { GATE_CACHE_MS } from './billing.constants.js';
import { TERMS_EXEMPT_ROLES, TERMS_VERSION } from './terms.constants.js';

/**
 * Has the company of the user accepted the current offer (signed by its head with KEP)?
 * Asked by the SessionGuard on every request; kept for a minute per instance, forgotten at once on signing.
 * Until a KEP check is configured the offer is not required — so a new version can be deployed safely.
 * OFFER_REQUIRED_FOR=self — only the companies that pay this module themselves must sign it (those of the portal
 * keep working as before).
 */
@Injectable()
export class OfferGateService {
  private readonly env = loadEnv();
  private readonly cache = new Map<string, { version: string | null; selfPaying: boolean; at: number }>();

  constructor(
    @InjectRepository(LegalEntity) private readonly entities: Repository<LegalEntity>,
    private readonly kep: KepVerifierService,
  ) {}

  /**
   * The offer is required for this user: works in a company, KEP check configured, not the main administrator
   * and — with OFFER_REQUIRED_FOR=self — the company pays this module itself (`billingRequired`).
   */
  required(user: Pick<ProjectsUser, 'role' | 'legalEntityId'>, selfPaying: boolean): boolean {
    if (!this.kep.available || !user.legalEntityId || TERMS_EXEMPT_ROLES.includes(user.role)) return false;
    return this.env.offerRequiredFor === 'all' || selfPaying;
  }

  async accepted(user: Pick<ProjectsUser, 'role' | 'legalEntityId'>): Promise<boolean> {
    if (!this.required(user, true)) return true;
    const entity = await this.entity(user.legalEntityId!);
    if (!this.required(user, entity.selfPaying)) return true;
    return entity.version === TERMS_VERSION;
  }

  private async entity(legalEntityId: string) {
    const hit = this.cache.get(legalEntityId);
    if (hit && Date.now() - hit.at < GATE_CACHE_MS) return hit;
    const entity = await this.entities.findOne({
      where: { id: legalEntityId },
      select: { id: true, offerVersion: true, billingRequired: true },
    });
    const row = { version: entity?.offerVersion ?? null, selfPaying: !!entity?.billingRequired, at: Date.now() };
    this.cache.set(legalEntityId, row);
    return row;
  }

  forget(legalEntityId: string) {
    this.cache.delete(legalEntityId);
  }
}
