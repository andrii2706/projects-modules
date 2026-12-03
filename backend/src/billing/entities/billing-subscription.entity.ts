import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { PlanCode } from '../../shared/interfaces/billing.interface.js';

/** The plan of a company that pays this module itself: the free period and what is paid (one per company). */
@Entity('billing_subscriptions')
export class BillingSubscription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'legal_entity_id', type: 'uuid', unique: true })
  legalEntityId: string;

  @Column({ type: 'varchar', length: 20 })
  plan: PlanCode;

  /** Free access until this day inclusive. */
  @Column({ name: 'trial_until', type: 'date' })
  trialUntil: string;

  /** Paid access until this day inclusive; null — nothing paid yet. */
  @Column({ name: 'paid_until', type: 'date', nullable: true })
  paidUntil: string | null;

  /** Enterprise: when the request was left and what the company wrote (the administrator agrees the terms). */
  @Column({ name: 'enterprise_requested_at', type: 'timestamptz', nullable: true })
  enterpriseRequestedAt: Date | null;

  @Column({ name: 'enterprise_note', type: 'varchar', length: 1000, default: '' })
  enterpriseNote: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
