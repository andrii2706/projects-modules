import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { encrypted } from '../../common/crypto/field-encryption.js';
import type { IssuePriority, IssueType } from '../../shared/interfaces/project.interface.js';

/** An issue (a card of the board). The description is encrypted in the database; the title is searchable. */
@Entity('issues')
export class Issue {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'project_id', type: 'uuid' })
  projectId: string;

  @Column({ name: 'legal_entity_id', type: 'uuid' })
  legalEntityId: string;

  @Column({ type: 'integer' })
  number: number;

  @Column({ type: 'varchar', length: 10 })
  type: IssueType;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'text', nullable: true, transformer: encrypted })
  description: string | null;

  @Column({ name: 'column_id', type: 'uuid' })
  columnId: string;

  /** The order inside the column: a card dropped between two takes the middle of their ranks. */
  @Column({ type: 'double precision' })
  rank: number;

  @Column({ type: 'varchar', length: 8, default: 'medium' })
  priority: IssuePriority;

  @Column({ name: 'assignee_id', type: 'uuid', nullable: true })
  assigneeId: string | null;

  @Column({ name: 'reporter_id', type: 'uuid', nullable: true })
  reporterId: string | null;

  /** The epic of a story / the issue of a subtask. */
  @Column({ name: 'parent_id', type: 'uuid', nullable: true })
  parentId: string | null;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  labels: string[];

  @Column({ name: 'story_points', type: 'smallint', nullable: true })
  storyPoints: number | null;

  @Column({ name: 'due_date', type: 'date', nullable: true })
  dueDate: string | null;

  /** «14:30» — the hour of the due date (Kyiv); null — the end of the day. */
  @Column({ name: 'due_time', type: 'varchar', length: 5, nullable: true })
  dueTime: string | null;

  /** When the work is planned to start (the Gantt chart); null — from the creation. */
  @Column({ name: 'start_date', type: 'date', nullable: true })
  startDate: string | null;

  @Column({ name: 'start_time', type: 'varchar', length: 5, nullable: true })
  startTime: string | null;

  /** The estimate in hours, in minutes («1д 2г» = 600). */
  @Column({ name: 'estimate_minutes', type: 'integer', nullable: true })
  estimateMinutes: number | null;

  /** Set by hand («Залишилось»); null — the estimate minus the time logged. */
  @Column({ name: 'remaining_minutes', type: 'integer', nullable: true })
  remainingMinutes: number | null;

  /** The colour of the cover of the card (Trello). */
  @Column({ type: 'varchar', length: 7, nullable: true })
  cover: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  /** When the issue reached a «done» column; null — not finished. */
  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;
}
