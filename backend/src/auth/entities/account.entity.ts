import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';
import { encrypted } from '../../common/crypto/field-encryption.js';

/**
 * An account of this module. Its rights (role, company) are set HERE. It comes in two ways: from the portal (SSO —
 * `portalUserId` ties it to the account of the portal) and by its own sign-in (a password and the code from the
 * phone — the module sold on its own). One person can have both: the same account.
 */
@Entity('accounts')
export class Account {
  @PrimaryColumn('uuid')
  id: string;

  /** The account of the portal that enters as this one; null — never came from the portal. */
  @Column({ name: 'portal_user_id', type: 'uuid', nullable: true })
  portalUserId: string | null;

  /** bcrypt; null — no own password yet (came from the portal; «Забули пароль» sets one). */
  @Column({ name: 'password_hash', type: 'varchar', length: 100, nullable: true, select: false })
  passwordHash: string | null;

  @Column({ name: 'password_changed_at', type: 'timestamptz', nullable: true })
  passwordChangedAt: Date | null;

  /** A temporary password of the main administrator: changed at the first sign-in (before the code from the phone). */
  @Column({ name: 'must_change_password', type: 'boolean', default: false })
  mustChangePassword: boolean;

  /** Until when the temporary password works; null — not a temporary one. */
  @Column({ name: 'temporary_password_expires_at', type: 'timestamptz', nullable: true })
  temporaryPasswordExpiresAt: Date | null;

  @Column({ name: 'failed_count', type: 'smallint', default: 0 })
  failedCount: number;

  @Column({ name: 'locked_until', type: 'timestamptz', nullable: true })
  lockedUntil: Date | null;

  /** The key of the authenticator app — encrypted in the database. */
  @Column({ name: 'mfa_secret', type: 'text', nullable: true, select: false, transformer: encrypted })
  mfaSecret: string | null;

  @Column({ name: 'mfa_enabled_at', type: 'timestamptz', nullable: true })
  mfaEnabledAt: Date | null;

  /** The step of the last accepted code: a code is never accepted twice. */
  @Column({ name: 'mfa_last_step', type: 'bigint', nullable: true, select: false })
  mfaLastStep: string | null;

  @Column({ name: 'mfa_failed_count', type: 'smallint', default: 0 })
  mfaFailedCount: number;

  /** Hashes of the unused recovery codes. */
  @Column({ name: 'mfa_recovery', type: 'text', array: true, default: () => "'{}'", select: false })
  mfaRecovery: string[];

  /** A new password ends the other sessions: the session carries the version it was issued for. */
  @Column({ name: 'session_version', type: 'integer', default: 0 })
  sessionVersion: number;

  @Column({ type: 'varchar', length: 200 })
  email: string;

  @Column({ name: 'full_name', type: 'varchar', length: 200 })
  fullName: string;

  @Column({ type: 'varchar', length: 20 })
  role: string;

  @Column({ name: 'legal_entity_id', type: 'uuid', nullable: true })
  legalEntityId: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ name: 'last_seen_at', type: 'timestamptz', nullable: true })
  lastSeenAt: Date | null;

  /** The working hours of a week — the norm of the chart «Завантаження». */
  @Column({ name: 'week_hours', type: 'smallint', default: 40 })
  weekHours: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
