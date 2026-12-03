import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Who did what with whose card: names of the changed fields only, never their values. */
@Entity('audit_log')
@Index(['legalEntityId', 'at'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'legal_entity_id', type: 'uuid', nullable: true })
  legalEntityId: string | null;

  @Column({ name: 'account_id', type: 'uuid', nullable: true })
  accountId: string | null;

  /** SIGN_IN, VIEW, CREATE, UPDATE, DISMISS … */
  @Column({ type: 'varchar', length: 30 })
  action: string;

  @Column({ type: 'varchar', length: 40 })
  entity: string;

  @Column({ name: 'entity_id', type: 'uuid', nullable: true })
  entityId: string | null;

  @Column({ type: 'text', array: true, default: '{}' })
  fields: string[];

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip: string | null;

  /** A short note that is not personal data: the reason of a support access. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  note: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  at: Date;
}
