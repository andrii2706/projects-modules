import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { BankTxStatus } from '../../shared/interfaces/billing.interface.js';
import { decimalColumn } from '../utils/billing.utils.js';

/**
 * One payment to the account of the seller, read from the bank (or a statement file) — kept once whatever how often
 * it is read again. MATCHED — paid an invoice; UNMATCHED — waits for the main administrator; IGNORED — not ours.
 */
@Entity('bank_transactions')
export class BankTransaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 64, unique: true })
  fingerprint: string;

  @Column({ name: 'booked_on', type: 'date' })
  bookedOn: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, transformer: decimalColumn })
  amount: number;

  @Column({ name: 'payer_name', type: 'varchar', length: 300, default: '' })
  payerName: string;

  @Column({ name: 'payer_code', type: 'varchar', length: 12, default: '' })
  payerCode: string;

  @Column({ name: 'payer_iban', type: 'varchar', length: 34, default: '' })
  payerIban: string;

  @Column({ type: 'varchar', length: 1000, default: '' })
  purpose: string;

  @Column({ name: 'doc_number', type: 'varchar', length: 60, default: '' })
  docNumber: string;

  /** api — the bank itself; file — a statement the administrator uploaded. */
  @Column({ type: 'varchar', length: 10 })
  source: 'api' | 'file';

  @Column({ type: 'varchar', length: 12 })
  status: BankTxStatus;

  @Column({ name: 'invoice_id', type: 'uuid', nullable: true })
  invoiceId: string | null;

  @Column({ name: 'legal_entity_id', type: 'uuid', nullable: true })
  legalEntityId: string | null;

  /** Why it was not recognised, an overpayment, how it was tied by hand. */
  @Column({ type: 'varchar', length: 300, default: '' })
  note: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
