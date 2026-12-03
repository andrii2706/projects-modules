import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../auth/entities/account.entity.js';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { BankService } from './bank/bank.service.js';
import { BankTickController, BillingController, VendorBillingController } from './billing.controller.js';
import { BankSyncRun } from './entities/bank-sync-run.entity.js';
import { BankTransaction } from './entities/bank-transaction.entity.js';
import { BillingService } from './billing.service.js';
import { BillingInvoice } from './entities/billing-invoice.entity.js';
import { BillingSettings } from './entities/billing-settings.entity.js';
import { BillingSubscription } from './entities/billing-subscription.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      BillingSubscription,
      BillingInvoice,
      BillingSettings,
      BankTransaction,
      BankSyncRun,
      LegalEntity,
      Account,
    ]),
  ],
  controllers: [BillingController, VendorBillingController, BankTickController],
  providers: [BillingService, BankService],
})
export class BillingModule {}
