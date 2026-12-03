import { CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/** «Відмічені»: a project the account keeps at hand (the star of Trello and Jira). */
@Entity('project_stars')
export class ProjectStar {
  @PrimaryColumn({ name: 'account_id', type: 'uuid' })
  accountId: string;

  @PrimaryColumn({ name: 'project_id', type: 'uuid' })
  projectId: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
