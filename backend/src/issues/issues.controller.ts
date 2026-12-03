import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../common/decorators/auth.decorators.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import {
  BoardQueryDto,
  ChecklistItemDto,
  CommentDto,
  CreateIssueDto,
  MoveIssueDto,
  UpdateChecklistItemDto,
  UpdateIssueDto,
  WatchDto,
  CreateWorklogDto,
  UpdateWorklogDto,
  WorklogQueryDto,
} from './issues.dto.js';
import { IssuesService } from './issues.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });

/** `:ref` — the key of the issue, «ПВ-214». */
@Controller()
export class IssuesController {
  constructor(private readonly issues: IssuesService) {}

  @Get('projects/:key/board')
  board(@CurrentUser() user: ProjectsUser, @Param('key') key: string, @Query() query: BoardQueryDto) {
    return this.issues.board(user, key, query.q);
  }

  @Post('projects/:key/issues')
  create(
    @CurrentUser() user: ProjectsUser,
    @Param('key') key: string,
    @Body() dto: CreateIssueDto,
    @Req() req: Request,
  ) {
    return this.issues.create(user, key, dto, req.ip ?? null);
  }

  @Get('issues/:ref')
  view(@CurrentUser() user: ProjectsUser, @Param('ref') ref: string) {
    return this.issues.view(user, ref);
  }

  @Patch('issues/:ref')
  update(
    @CurrentUser() user: ProjectsUser,
    @Param('ref') ref: string,
    @Body() dto: UpdateIssueDto,
    @Req() req: Request,
  ) {
    return this.issues.update(user, ref, dto, req.ip ?? null);
  }

  @Post('issues/:ref/move')
  @HttpCode(200)
  move(@CurrentUser() user: ProjectsUser, @Param('ref') ref: string, @Body() dto: MoveIssueDto) {
    return this.issues.move(user, ref, dto);
  }

  @Delete('issues/:ref')
  @HttpCode(204)
  remove(@CurrentUser() user: ProjectsUser, @Param('ref') ref: string, @Req() req: Request) {
    return this.issues.remove(user, ref, req.ip ?? null);
  }

  @Post('issues/:ref/comments')
  addComment(@CurrentUser() user: ProjectsUser, @Param('ref') ref: string, @Body() dto: CommentDto) {
    return this.issues.addComment(user, ref, dto);
  }

  @Patch('issues/:ref/comments/:id')
  editComment(
    @CurrentUser() user: ProjectsUser,
    @Param('ref') ref: string,
    @Param('id', uuid) id: string,
    @Body() dto: CommentDto,
  ) {
    return this.issues.editComment(user, ref, id, dto);
  }

  @Delete('issues/:ref/comments/:id')
  @HttpCode(204)
  removeComment(@CurrentUser() user: ProjectsUser, @Param('ref') ref: string, @Param('id', uuid) id: string) {
    return this.issues.removeComment(user, ref, id);
  }

  @Post('issues/:ref/checklist')
  addItem(@CurrentUser() user: ProjectsUser, @Param('ref') ref: string, @Body() dto: ChecklistItemDto) {
    return this.issues.addItem(user, ref, dto);
  }

  @Patch('issues/:ref/checklist/:id')
  updateItem(
    @CurrentUser() user: ProjectsUser,
    @Param('ref') ref: string,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateChecklistItemDto,
  ) {
    return this.issues.updateItem(user, ref, id, dto);
  }

  @Delete('issues/:ref/checklist/:id')
  removeItem(@CurrentUser() user: ProjectsUser, @Param('ref') ref: string, @Param('id', uuid) id: string) {
    return this.issues.removeItem(user, ref, id);
  }

  /** «Стежу» / «Не стежу»: the letters about this issue. */
  @Put('issues/:ref/watch')
  watch(@CurrentUser() user: ProjectsUser, @Param('ref') ref: string, @Body() dto: WatchDto) {
    return this.issues.setWatching(user, ref, dto.watching);
  }

  @Get('issues/:ref/worklogs')
  worklogs(@CurrentUser() user: ProjectsUser, @Param('ref') ref: string, @Query() query: WorklogQueryDto) {
    return this.issues.worklogList(user, ref, !!query.children);
  }

  @Post('issues/:ref/worklogs')
  addWorklog(@CurrentUser() user: ProjectsUser, @Param('ref') ref: string, @Body() dto: CreateWorklogDto) {
    return this.issues.addWorklog(user, ref, dto);
  }

  @Patch('issues/:ref/worklogs/:id')
  updateWorklog(
    @CurrentUser() user: ProjectsUser,
    @Param('ref') ref: string,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateWorklogDto,
  ) {
    return this.issues.updateWorklog(user, ref, id, dto);
  }

  @Delete('issues/:ref/worklogs/:id')
  removeWorklog(@CurrentUser() user: ProjectsUser, @Param('ref') ref: string, @Param('id', uuid) id: string) {
    return this.issues.removeWorklog(user, ref, id);
  }
}
