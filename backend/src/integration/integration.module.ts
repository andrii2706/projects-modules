import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { OfferSignature } from '../billing/entities/offer-signature.entity.js';
import { IntegrationController } from './integration.controller.js';
import { IntegrationService } from './integration.service.js';
import { ServiceTokenGuard } from './service-token.guard.js';

/** The requests of the portal itself (service tokens): the offer of the companies for its main administrator. */
@Module({
  imports: [TypeOrmModule.forFeature([LegalEntity, OfferSignature])],
  providers: [IntegrationService, ServiceTokenGuard],
  controllers: [IntegrationController],
})
export class IntegrationModule {}
