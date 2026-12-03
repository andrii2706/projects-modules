import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** A point of the checklist of a card (Trello). */
@Entity('checklist_items')
export class ChecklistItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'issue_id', type: 'uuid' })
  issueId: string;

  @Column({ type: 'varchar', length: 300 })
  text: string;

  @Column({ type: 'boolean', default: false })
  done: boolean;

  @Column({ type: 'integer' })
  position: number;
}
