import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type {
  BuyerDetails,
  InvoiceStatus,
  PlanCode,
  SellerDetails,
} from '../../shared/interfaces/billing.interface.js';
import { decimalColumn } from '../utils/billing.utils.js';

/**
 * An invoice («рахунок на оплату»). The seller and the buyer are copied at issue time — a later change of the
 * requisites does not change an issued invoice.
 */
@Entity('billing_invoices')
export class BillingInvoice {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'int' })
  year: number;

  @Column({ type: 'int' })
  sequence: number;

  @Column({ type: 'varchar', length: 40, unique: true })
  number: string;

  /** null — the company was deleted; the invoice stays (accounting). */
  @Column({ name: 'subscription_id', type: 'uuid', nullable: true })
  subscriptionId: string | null;

  @Column({ name: 'legal_entity_id', type: 'uuid', nullable: true })
  legalEntityId: string | null;

  @Column({ type: 'varchar', length: 20 })
  plan: PlanCode;

  @Column({ name: 'period_from', type: 'date' })
  periodFrom: string;

  @Column({ name: 'period_to', type: 'date' })
  periodTo: string;

  /** The line of the invoice: the service, the plan, the period. */
  @Column({ type: 'varchar', length: 500 })
  description: string;

  /** Without VAT / VAT / to pay, UAH. */
  @Column({ type: 'numeric', precision: 12, scale: 2, transformer: decimalColumn })
  net: number;

  @Column({ name: 'vat_amount', type: 'numeric', precision: 12, scale: 2, transformer: decimalColumn })
  vatAmount: number;

  @Column({ type: 'numeric', precision: 12, scale: 2, transformer: decimalColumn })
  total: number;

  @Column({ name: 'issued_at', type: 'date' })
  issuedAt: string;

  @Column({ name: 'due_date', type: 'date' })
  dueDate: string;

  @Column({ type: 'varchar', length: 20, default: 'ISSUED' })
  status: InvoiceStatus;

  @Column({ name: 'paid_at', type: 'date', nullable: true })
  paidAt: string | null;

  /** bank — recognised in the statement of the bank; manual — marked by the main administrator. */
  @Column({ name: 'paid_how', type: 'varchar', length: 10, nullable: true })
  paidHow: 'bank' | 'manual' | null;

  /** The payment of the statement that paid it. */
  @Column({ name: 'bank_transaction_id', type: 'uuid', nullable: true })
  bankTransactionId: string | null;

  /** Last sent by mail (with the PDF). */
  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
  sentAt: Date | null;

  @Column({ type: 'jsonb' })
  seller: SellerDetails;

  @Column({ type: 'jsonb' })
  buyer: BuyerDetails;

  @Column({ name: 'created_by', type: 'varchar', length: 200, default: '' })
  createdBy: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
