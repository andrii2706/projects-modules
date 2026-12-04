import { timingSafeEqual } from 'node:crypto';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { AllowPendingTerms, Public } from '../common/decorators/auth.decorators.js';
import { loadEnv } from '../config/env.js';
import { BankService } from './bank/bank.service.js';
import { STATEMENT_MAX_BYTES } from './billing.constants.js';
import { ADMIN_ROLE } from '../auth/auth.constants.js';
import { CurrentUser } from '../common/decorators/auth.decorators.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import type { OfferDocument, OfferStatus, PlanCode, TermsDocument } from '../shared/interfaces/billing.interface.js';
import {
  BillingRequiredDto,
  BillingSettingsDto,
  ChoosePlanDto,
  IgnoreTransactionDto,
  LinkTransactionDto,
  OfferDocumentDto,
  OfferSignDto,
  PaidDto,
  SendInvoiceDto,
  TrialDto,
  VendorInvoiceDto,
} from './billing.dto.js';
import { BillingService } from './billing.service.js';
import { OfferService } from './offer.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });

/** The PDF goes straight to the browser, never cached (an invoice of a company). */
function sendPdf(res: Response, file: { buffer: Buffer; filename: string }) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`);
  res.setHeader('Cache-Control', 'no-store');
  res.end(file.buffer);
}

/**
 * The public offer: its text is public; it is accepted only by the KEP of the head of the company on the statement
 * of acceptance. Open while the offer is not signed yet (and while the company has not paid).
 */
@Controller('terms')
@AllowPendingTerms()
export class TermsController {
  constructor(
    private readonly billing: BillingService,
    private readonly offers: OfferService,
  ) {}

  @Public()
  @Get()
  terms(): Promise<TermsDocument> {
    return this.billing.terms();
  }

  @Get('status')
  status(@CurrentUser() user: ProjectsUser): Promise<OfferStatus> {
    return this.offers.status(user);
  }

  /** The statement of acceptance to sign (the head of the company). */
  @Post('document')
  document(
    @CurrentUser() user: ProjectsUser,
    @Body() dto: OfferDocumentDto,
    @Req() req: Request,
  ): Promise<OfferDocument> {
    return this.offers.document(user, dto, req.ip ?? null);
  }

  /** The head's detached KEP signature of the statement; the company may work from now on. */
  @Post('document/:id/sign')
  @HttpCode(200)
  sign(
    @CurrentUser() user: ProjectsUser,
    @Param('id', uuid) id: string,
    @Body() dto: OfferSignDto,
    @Req() req: Request,
  ): Promise<OfferStatus> {
    return this.offers.sign(user, id, dto.signature, req.ip ?? null);
  }
}

/** «Оплата»: the company sees where it stands and pays; its heads choose the plan and take the invoices. */
@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  view(@CurrentUser() user: ProjectsUser) {
    return this.billing.view(user);
  }

  @Post('plan')
  @HttpCode(200)
  choose(@CurrentUser() user: ProjectsUser, @Body() dto: ChoosePlanDto, @Req() req: Request) {
    return this.billing.choosePlan(user, dto.plan as PlanCode, dto.note ?? '', req.ip ?? null);
  }

  @Post('renew')
  @HttpCode(200)
  renew(@CurrentUser() user: ProjectsUser, @Req() req: Request) {
    return this.billing.renew(user, req.ip ?? null);
  }

  @Get('invoices/:id/pdf')
  async pdf(@CurrentUser() user: ProjectsUser, @Param('id', uuid) id: string, @Res() res: Response) {
    sendPdf(res, await this.billing.invoiceFile(id, user));
  }

  /** The invoice by mail with its PDF — to the accountant who pays, or to the heads of the company. */
  @Post('invoices/:id/send')
  @HttpCode(200)
  send(
    @CurrentUser() user: ProjectsUser,
    @Param('id', uuid) id: string,
    @Body() dto: SendInvoiceDto,
    @Req() req: Request,
  ) {
    return this.billing.sendInvoice(id, dto.email, user, req.ip ?? null);
  }
}

/** BANK_TICK=external: Cloud Scheduler calls it at 9:00 and 17:00 on working days with the header X-Bank-Token. */
@Controller('internal/bank')
export class BankTickController {
  private readonly env = loadEnv();

  constructor(private readonly bank: BankService) {}

  @Public()
  @Post('tick')
  @HttpCode(200)
  async tick(@Headers('x-bank-token') token: string | undefined) {
    if (this.env.bankTick !== 'external') throw new NotFoundException();
    const want = Buffer.from(this.env.bankTickToken);
    const got = Buffer.from(token ?? '');
    if (got.length !== want.length || !timingSafeEqual(got, want)) throw new UnauthorizedException();
    return (await this.bank.tick()) ?? { skipped: true };
  }
}

/**
 * «Оплати модуля» of the main administrator: who pays here, the prices and the requisites, the invoices — marked
 * paid when the money comes. The only place his support access may change anything.
 */
@Controller('billing/vendor')
export class VendorBillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly bank: BankService,
  ) {}

  private admin(user: ProjectsUser) {
    if (user.role !== ADMIN_ROLE) throw new ForbiddenException('Лише для головного адміністратора');
    return user;
  }

  @Get('companies')
  companies(@CurrentUser() user: ProjectsUser) {
    this.admin(user);
    return this.billing.companies();
  }

  @Put('companies/:id/required')
  required(
    @CurrentUser() user: ProjectsUser,
    @Param('id', uuid) id: string,
    @Body() dto: BillingRequiredDto,
    @Req() req: Request,
  ) {
    return this.billing.setRequired(id, dto.required, this.admin(user), req.ip ?? null);
  }

  @Post('companies/:id/trial')
  @HttpCode(200)
  trial(@CurrentUser() user: ProjectsUser, @Param('id', uuid) id: string, @Body() dto: TrialDto, @Req() req: Request) {
    return this.billing.extendTrial(id, dto.until, this.admin(user), req.ip ?? null);
  }

  @Post('companies/:id/invoices')
  invoice(
    @CurrentUser() user: ProjectsUser,
    @Param('id', uuid) id: string,
    @Body() dto: VendorInvoiceDto,
    @Req() req: Request,
  ) {
    return this.billing.vendorInvoice(id, dto, this.admin(user), req.ip ?? null);
  }

  @Get('invoices')
  invoices(@CurrentUser() user: ProjectsUser, @Query('company') company?: string) {
    this.admin(user);
    return this.billing.vendorInvoices(company && /^[0-9a-f-]{36}$/i.test(company) ? company : undefined);
  }

  @Post('invoices/:id/paid')
  @HttpCode(200)
  paid(@CurrentUser() user: ProjectsUser, @Param('id', uuid) id: string, @Body() dto: PaidDto, @Req() req: Request) {
    return this.billing.markPaid(id, dto.paidAt, this.admin(user), req.ip ?? null);
  }

  @Post('invoices/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: ProjectsUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.billing.cancel(id, this.admin(user), req.ip ?? null);
  }

  @Post('invoices/:id/send')
  @HttpCode(200)
  sendInvoice(
    @CurrentUser() user: ProjectsUser,
    @Param('id', uuid) id: string,
    @Body() dto: SendInvoiceDto,
    @Req() req: Request,
  ) {
    return this.billing.sendInvoice(id, dto.email, this.admin(user), req.ip ?? null);
  }

  // ── the bank ─────────────────────────────────────────────────────────────────────────────────────────────────

  @Get('bank')
  bankStatus(@CurrentUser() user: ProjectsUser) {
    this.admin(user);
    return this.bank.status();
  }

  @Post('bank/sync')
  @HttpCode(200)
  syncNow(@CurrentUser() user: ProjectsUser, @Req() req: Request) {
    return this.bank.syncNow(this.admin(user), req.ip ?? null);
  }

  /** The statement file of the bank (1C / CSV): the file stays in memory, never on the disk of the server. */
  @Post('bank/statement')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: STATEMENT_MAX_BYTES + 1, files: 1, fields: 2 } }))
  statement(
    @CurrentUser() user: ProjectsUser,
    @UploadedFile() file: { buffer: Buffer; size: number; originalname?: string } | undefined,
    @Req() req: Request,
  ) {
    return this.bank.upload(file, this.admin(user), req.ip ?? null);
  }

  @Post('bank/transactions/:id/link')
  @HttpCode(200)
  link(
    @CurrentUser() user: ProjectsUser,
    @Param('id', uuid) id: string,
    @Body() dto: LinkTransactionDto,
    @Req() req: Request,
  ) {
    return this.bank.link(id, dto, this.admin(user), req.ip ?? null);
  }

  @Post('bank/transactions/:id/ignore')
  @HttpCode(200)
  ignore(
    @CurrentUser() user: ProjectsUser,
    @Param('id', uuid) id: string,
    @Body() dto: IgnoreTransactionDto,
    @Req() req: Request,
  ) {
    return this.bank.ignore(id, dto.note ?? '', this.admin(user), req.ip ?? null);
  }

  @Get('settings')
  settings(@CurrentUser() user: ProjectsUser) {
    this.admin(user);
    return this.billing.settings();
  }

  @Put('settings')
  update(@CurrentUser() user: ProjectsUser, @Body() dto: BillingSettingsDto, @Req() req: Request) {
    return this.billing.updateSettings(dto, this.admin(user), req.ip ?? null);
  }
}
