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

  /** The edition of the public offer its head accepted with KEP (TERMS_VERSION); null — never. */
  @Column({ name: 'offer_version', type: 'varchar', length: 20, nullable: true })
  offerVersion: string | null;

  @Column({ name: 'offer_signed_at', type: 'timestamptz', nullable: true })
  offerSignedAt: Date | null;

  /** The head as the statement of acceptance of the offer names him (who signs it with KEP). */
  @Column({ name: 'head_name', type: 'varchar', length: 200, default: '' })
  headName: string;

  @Column({ name: 'head_position', type: 'varchar', length: 100, default: '' })
  headPosition: string;

  /** The address of the company (the statement of acceptance of the offer). */
  @Column({ type: 'varchar', length: 300, default: '' })
  address: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
