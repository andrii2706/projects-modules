import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../auth/entities/account.entity.js';
import { BoardColumn } from '../projects/entities/board-column.entity.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { ChecklistItem } from './entities/checklist-item.entity.js';
import { IssueComment } from './entities/issue-comment.entity.js';
import { IssueEvent } from './entities/issue-event.entity.js';
import { Issue } from './entities/issue.entity.js';
import { IssueWorklog } from './entities/issue-worklog.entity.js';
import { IssuesController } from './issues.controller.js';
import { IssuesService } from './issues.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Issue, IssueComment, ChecklistItem, IssueEvent, IssueWorklog, BoardColumn, Account]),
    ProjectsModule,
  ],
  controllers: [IssuesController],
  providers: [IssuesService],
  exports: [IssuesService],
})
export class IssuesModule {}
