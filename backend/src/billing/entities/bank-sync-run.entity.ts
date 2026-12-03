import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * One reading of the bank: the scheduled ones (the slot «2026-11-30 09» — once, whatever how many instances run),
 * the ones the administrator started and the uploaded files. The page «Оплати модуля» shows the last ones.
 */
@Entity('bank_sync_runs')
export class BankSyncRun {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** «2026-11-30 09» / «2026-11-30 17» — a scheduled one; «manual …» / «file …» — the others. */
  @Column({ type: 'varchar', length: 20, unique: true })
  slot: string;

  @Column({ name: 'from_day', type: 'date' })
  fromDay: string;

  @Column({ name: 'to_day', type: 'date' })
  toDay: string;

  @Column({ type: 'varchar', length: 10 })
  source: 'api' | 'file';

  @Column({ name: 'started_at', type: 'timestamptz', default: () => 'now()' })
  startedAt: Date;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt: Date | null;

  @Column({ type: 'int', default: 0 })
  read: number;

  @Column({ type: 'int', default: 0 })
  added: number;

  @Column({ type: 'int', default: 0 })
  matched: number;

  @Column({ type: 'int', default: 0 })
  unmatched: number;

  /** Invoices for the next period issued (and sent) because the paid one ends soon. */
  @Column({ type: 'int', default: 0 })
  renewed: number;

  @Column({ type: 'varchar', length: 500, default: '' })
  error: string;
}
