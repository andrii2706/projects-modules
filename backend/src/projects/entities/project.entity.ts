import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { encrypted } from '../../common/crypto/field-encryption.js';
import type { ProjectType } from '../../shared/interfaces/project.interface.js';

/** A project of a legal entity: its key names the issues (ПВ-214), its type decides the board. */
@Entity('projects')
export class Project {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'legal_entity_id', type: 'uuid' })
  legalEntityId: string;

  @Column({ type: 'varchar', length: 10 })
  key: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 10 })
  type: ProjectType;

  @Column({ type: 'text', nullable: true, transformer: encrypted })
  description: string | null;

  @Column({ type: 'varchar', length: 7 })
  color: string;

  @Column({ name: 'lead_id', type: 'uuid', nullable: true })
  leadId: string | null;

  /** The number of the last issue; the next one takes +1 atomically. */
  @Column({ name: 'issue_seq', type: 'integer', default: 0 })
  issueSeq: number;

  /** The start and the deadline of the project: Kyiv wall time, the hour is optional. */
  @Column({ name: 'start_date', type: 'date', nullable: true })
  startDate: string | null;

  @Column({ name: 'start_time', type: 'varchar', length: 5, nullable: true })
  startTime: string | null;

  @Column({ name: 'deadline_date', type: 'date', nullable: true })
  deadlineDate: string | null;

  @Column({ name: 'deadline_time', type: 'varchar', length: 5, nullable: true })
  deadlineTime: string | null;

  /** So many days before the deadline a letter reminds of it (and every day after it, until finished). */
  @Column({ name: 'remind_days', type: 'smallint', array: true, default: () => "'{7,1}'" })
  remindDays: number[];

  /** The day of the last reminder — one letter a day. */
  @Column({ name: 'deadline_reminded_on', type: 'date', nullable: true })
  deadlineRemindedOn: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @Column({ name: 'archived_at', type: 'timestamptz', nullable: true })
  archivedAt: Date | null;
}
