import {
  BadRequestException,
  Controller,
  Get,
  Logger,
  Param,
  Query,
  Res,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../common/decorators/auth.decorators.js';
import {
  OFFER_FILE_KINDS,
  SERVICE_SCOPES,
  type ModuleOffersAnswer,
  type OfferFileKind,
} from '../platform/contracts/session.js';
import { SERVICE_SCOPE } from './integration.constants.js';
import { IntegrationService } from './integration.service.js';
import { ServiceTokenGuard } from './service-token.guard.js';
import { parseCodes } from './utils/offer-status.utils.js';

/**
 * What the portal asks of the module by itself (its main administrator, «Оплати → Оферти»): who signed the offer.
 * No session: the service token of the portal (ServiceTokenGuard) — a person cannot call it from a browser.
 */
@Controller('integration')
@Public()
@UseGuards(ServiceTokenGuard)
export class IntegrationController {
  private readonly logger = new Logger(IntegrationController.name);

  constructor(private readonly integration: IntegrationService) {}

  @Get('offers')
  @SetMetadata(SERVICE_SCOPE, SERVICE_SCOPES.offers)
  async offers(@Query('codes') codes: string | undefined): Promise<ModuleOffersAnswer> {
    const list = parseCodes(codes);
    this.logger.log(`Portal requested the offer state: ${list.length} companies`);
    return this.integration.offers(list);
  }

  @Get('offers/:code/:kind')
  @SetMetadata(SERVICE_SCOPE, SERVICE_SCOPES.offers)
  async file(@Param('code') code: string, @Param('kind') kind: string, @Res() res: Response) {
    if (!OFFER_FILE_KINDS.includes(kind as OfferFileKind)) throw new BadRequestException('Невідомий файл оферти');
    const [one] = parseCodes(code);
    const f = await this.integration.file(one ?? '', kind as OfferFileKind);
    this.logger.log(`Portal downloaded the offer ${kind === 'document' ? 'text' : 'signature'}`);
    res.setHeader('Content-Type', f.type);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    res.setHeader('Cache-Control', 'no-store');
    res.end(f.buffer);
  }
}
