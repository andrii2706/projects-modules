import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../common/decorators/auth.decorators.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import {
  AddMembersDto,
  CreateColumnDto,
  CreateProjectDto,
  RemoveColumnQuery,
  UpdateColumnDto,
  UpdateMemberDto,
  UpdateProjectDto,
} from './projects.dto.js';
import { ProjectsService } from './projects.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });

@Controller()
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get('home')
  home(@CurrentUser() user: ProjectsUser) {
    return this.projects.home(user);
  }

  @Get('people')
  people(@CurrentUser() user: ProjectsUser) {
    return this.projects.people(user);
  }

  @Get('projects')
  list(@CurrentUser() user: ProjectsUser) {
    return this.projects.list(user);
  }

  @Post('projects')
  create(@CurrentUser() user: ProjectsUser, @Body() dto: CreateProjectDto, @Req() req: Request) {
    return this.projects.create(user, dto, req.ip ?? null);
  }

  @Get('projects/:key')
  view(@CurrentUser() user: ProjectsUser, @Param('key') key: string) {
    return this.projects.view(user, key);
  }

  @Patch('projects/:key')
  update(
    @CurrentUser() user: ProjectsUser,
    @Param('key') key: string,
    @Body() dto: UpdateProjectDto,
    @Req() req: Request,
  ) {
    return this.projects.update(user, key, dto, req.ip ?? null);
  }

  @Put('projects/:key/star')
  star(@CurrentUser() user: ProjectsUser, @Param('key') key: string) {
    return this.projects.star(user, key, true);
  }

  @Delete('projects/:key/star')
  unstar(@CurrentUser() user: ProjectsUser, @Param('key') key: string) {
    return this.projects.star(user, key, false);
  }

  @Post('projects/:key/columns')
  addColumn(
    @CurrentUser() user: ProjectsUser,
    @Param('key') key: string,
    @Body() dto: CreateColumnDto,
    @Req() req: Request,
  ) {
    return this.projects.addColumn(user, key, dto, req.ip ?? null);
  }

  @Patch('projects/:key/columns/:id')
  updateColumn(
    @CurrentUser() user: ProjectsUser,
    @Param('key') key: string,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateColumnDto,
    @Req() req: Request,
  ) {
    return this.projects.updateColumn(user, key, id, dto, req.ip ?? null);
  }

  @Delete('projects/:key/columns/:id')
  removeColumn(
    @CurrentUser() user: ProjectsUser,
    @Param('key') key: string,
    @Param('id', uuid) id: string,
    @Query() query: RemoveColumnQuery,
    @Req() req: Request,
  ) {
    return this.projects.removeColumn(user, key, id, req.ip ?? null, query.moveTo ?? null);
  }

  @Get('projects/:key/members')
  members(@CurrentUser() user: ProjectsUser, @Param('key') key: string) {
    return this.projects.members(user, key);
  }

  @Post('projects/:key/members')
  addMembers(
    @CurrentUser() user: ProjectsUser,
    @Param('key') key: string,
    @Body() dto: AddMembersDto,
    @Req() req: Request,
  ) {
    return this.projects.addMembers(user, key, dto, req.ip ?? null);
  }

  @Patch('projects/:key/members/:id')
  updateMember(
    @CurrentUser() user: ProjectsUser,
    @Param('key') key: string,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateMemberDto,
    @Req() req: Request,
  ) {
    return this.projects.updateMember(user, key, id, dto, req.ip ?? null);
  }

  @Delete('projects/:key/members/:id')
  removeMember(
    @CurrentUser() user: ProjectsUser,
    @Param('key') key: string,
    @Param('id', uuid) id: string,
    @Req() req: Request,
  ) {
    return this.projects.removeMember(user, key, id, req.ip ?? null);
  }
}
