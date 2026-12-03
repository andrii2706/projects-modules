import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** A legal entity (company): from the portal (its ЄДРПОУ and name in the SSO ticket) or registered here itself. */
@Entity('legal_entities')
export class LegalEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 10, unique: true })
  edrpou: string;

  @Column({ type: 'varchar', length: 300 })
  name: string;

  /** portal — named by the portal / the command line; self — registered on the sign-up page of this module. */
  @Column({ type: 'varchar', length: 10, default: 'portal' })
  source: 'portal' | 'self';

  /** How the company works with projects (it, audit, legal, general); null — not chosen (the neutral words). */
  @Column({ type: 'varchar', length: 10, nullable: true })
  industry: string | null;

  /**
   * Pays this module itself (its own invoices, the page «Оплата»): a company registered here, or one the main
   * administrator switched over. false — pays through the portal (or by a separate agreement).
   */
  @Column({ name: 'billing_required', type: 'boolean', default: false })
  billingRequired: boolean;

  /** Since when it pays here: the free period counts from this day. */
  @Column({ name: 'billing_since', type: 'date', nullable: true })
  billingSince: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
