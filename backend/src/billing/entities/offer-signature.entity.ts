import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { OfferSignatureStatus } from '../../shared/interfaces/billing.interface.js';
import type { KepLevel } from '../../shared/interfaces/kep.interface.js';

/**
 * The acceptance of the offer by a company: the statement with the offer text and the details of the company,
 * signed with the KEP of its head. PENDING — offered for signing; SIGNED — the proof of the agreement (the exact
 * text and the signature itself are kept here).
 */
@Entity('offer_signatures')
@Index(['legalEntityId', 'termsVersion'])
export class OfferSignature {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'legal_entity_id', type: 'uuid' })
  legalEntityId: string;

  @Column({ name: 'terms_version', type: 'varchar', length: 20 })
  termsVersion: string;

  /** The exact text offered for signing (UTF-8). */
  @Column({ type: 'text' })
  document: string;

  @Column({ name: 'document_sha256', type: 'varchar', length: 64 })
  documentSha256: string;

  @Column({ type: 'varchar', length: 10, default: 'PENDING' })
  status: OfferSignatureStatus;

  @Column({ name: 'signer_name', type: 'varchar', length: 300, default: '' })
  signerName: string;

  /** The РНОКПП of the signer — masked only, never kept in full. */
  @Column({ name: 'signer_drfo_masked', type: 'varchar', length: 20, default: '' })
  signerDrfoMasked: string;

  @Column({ name: 'signer_issuer', type: 'varchar', length: 500, default: '' })
  signerIssuer: string;

  @Column({ name: 'kep_level', type: 'varchar', length: 10, nullable: true })
  kepLevel: KepLevel | null;

  /** The detached signature (CMS, DER) exactly as checked — the proof; null until signed. */
  @Column({ type: 'bytea', nullable: true, select: false })
  signature: Buffer | null;

  /** Who formed the statement and who added the signature (the head's KEP may be applied by an assistant). */
  @Column({ name: 'requested_by', type: 'uuid', nullable: true })
  requestedBy: string | null;

  @Column({ name: 'signed_by', type: 'uuid', nullable: true })
  signedBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'signed_at', type: 'timestamptz', nullable: true })
  signedAt: Date | null;
}
