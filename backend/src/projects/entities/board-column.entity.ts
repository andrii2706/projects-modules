import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { ColumnCategory } from '../../shared/interfaces/project.interface.js';

/** A column of the board = a status of the issues of the project (the workflow of stage 4 builds on them). */
@Entity('board_columns')
export class BoardColumn {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'project_id', type: 'uuid' })
  projectId: string;

  @Column({ type: 'varchar', length: 60 })
  name: string;

  @Column({ type: 'varchar', length: 10 })
  category: ColumnCategory;

  @Column({ type: 'integer' })
  position: number;

  /** Work in progress limit (Kanban): more cards are allowed, the column is highlighted. */
  @Column({ name: 'wip_limit', type: 'integer', nullable: true })
  wipLimit: number | null;
}
