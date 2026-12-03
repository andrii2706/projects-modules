import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import type { SellerDetails } from '../../shared/interfaces/billing.interface.js';
import { decimalColumn } from '../utils/billing.utils.js';

/** The prices and the requisites of the seller — one row, set by the main administrator. */
@Entity('billing_settings')
export class BillingSettings {
  @PrimaryColumn({ type: 'int' })
  id: number;

  /** The requisites printed on the invoices. */
  @Column({ type: 'jsonb', nullable: true })
  seller: Partial<SellerDetails> | null;

  /** UAH to pay per month / per year (with VAT, if the seller pays it); null — the plan is not offered. */
  @Column({
    name: 'monthly_price',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalColumn,
  })
  monthlyPrice: number | null;

  @Column({
    name: 'yearly_price',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalColumn,
  })
  yearlyPrice: number | null;

  @Column({ name: 'service_name', type: 'varchar', length: 300, default: '' })
  serviceName: string;

  @Column({ name: 'invoice_prefix', type: 'varchar', length: 20, default: '' })
  invoicePrefix: string;

  @Column({ name: 'due_days', type: 'int', default: 5 })
  dueDays: number;

  @Column({ name: 'trial_days', type: 'int', default: 14 })
  trialDays: number;

  @Column({ name: 'updated_by', type: 'varchar', length: 200, default: '' })
  updatedBy: string;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
