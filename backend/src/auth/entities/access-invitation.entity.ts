import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * An invitation into this module: the head of the company names the email and the role here; the first entrance
 * of that person (from the portal, with the same email) creates the account. Without an invitation nobody gets in —
 * whatever the portal says about him.
 */
@Entity('access_invitations')
export class AccessInvitation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 200 })
  email: string;

  @Column({ type: 'varchar', length: 20 })
  role: string;

  /** null — the main administrator (only the command line invites him). */
  @Column({ name: 'legal_entity_id', type: 'uuid', nullable: true })
  legalEntityId: string | null;

  @Column({ name: 'invited_by', type: 'uuid', nullable: true })
  invitedBy: string | null;

  /** The hash of the token of the link of the letter (the own sign-in: the person sets a password by it). */
  @Column({ name: 'token_hash', type: 'varchar', length: 64, nullable: true, select: false })
  tokenHash: string | null;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true })
  acceptedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
