import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../auth/entities/account.entity.js';
import { AccessService } from './access.service.js';
import { BoardColumn } from './entities/board-column.entity.js';
import { ProjectStar } from './entities/project-star.entity.js';
import { Project } from './entities/project.entity.js';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Project, ProjectStar, BoardColumn, Account])],
  controllers: [ProjectsController],
  providers: [AccessService, ProjectsService],
  exports: [AccessService, ProjectsService],
})
export class ProjectsModule {}
