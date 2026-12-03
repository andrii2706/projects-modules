import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * The history of an issue (Jira «Історія»): created, a field changed, moved, a comment, the checklist.
 * The values of the description and of comments are never copied here — only that they changed.
 */
@Entity('issue_events')
export class IssueEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'issue_id', type: 'uuid' })
  issueId: string;

  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId: string | null;

  /** created · field · moved · comment · checklist */
  @Column({ type: 'varchar', length: 20 })
  kind: string;

  @Column({ type: 'varchar', length: 30, nullable: true })
  field: string | null;

  @Column({ name: 'from_value', type: 'varchar', length: 300, nullable: true })
  fromValue: string | null;

  @Column({ name: 'to_value', type: 'varchar', length: 300, nullable: true })
  toValue: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  at: Date;
}
