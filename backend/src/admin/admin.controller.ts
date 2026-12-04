import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../common/decorators/auth.decorators.js';
import { isMainAdmin } from '../common/utils/entity-scope.utils.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import { ADMIN_ONLY_MESSAGE } from './admin.constants.js';
import {
  AdminActivityQuery,
  AdminUsersQuery,
  CreateAdminUserDto,
  UpdateAdminCompanyDto,
  UpdateAdminUserDto,
} from './admin.dto.js';
import { AdminUsersService } from './admin-users.service.js';
import { AdminService } from './admin.service.js';

// the ids of the portal accounts may be of any version
const uuid = new ParseUUIDPipe();

/**
 * The pages of the main administrator (as in «Військовий облік»): every company, every account, the journal of the
 * module. Only the main administrator signed in here — never a support access from the portal, never a company.
 */
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly users: AdminUsersService,
  ) {}

  private only(user: ProjectsUser): ProjectsUser {
    if (!isMainAdmin(user)) throw new ForbiddenException(ADMIN_ONLY_MESSAGE);
    return user;
  }

  @Get('companies')
  companies(@CurrentUser() user: ProjectsUser) {
    this.only(user);
    return this.admin.companies();
  }

  @Get('companies/:id')
  company(@CurrentUser() user: ProjectsUser, @Param('id', uuid) id: string) {
    this.only(user);
    return this.admin.company(id);
  }

  @Patch('companies/:id')
  updateCompany(
    @CurrentUser() user: ProjectsUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateAdminCompanyDto,
    @Req() req: Request,
  ) {
    return this.admin.updateCompany(this.only(user), id, dto, req.ip ?? null);
  }

  @Get('users')
  list(@CurrentUser() user: ProjectsUser, @Query() query: AdminUsersQuery) {
    return this.users.list(this.only(user), query);
  }

  /** The temporary password is in the answer once — the administrator hands it to the person himself. */
  @Post('users')
  create(@CurrentUser() user: ProjectsUser, @Body() dto: CreateAdminUserDto, @Req() req: Request) {
    return this.users.create(this.only(user), dto, req.ip ?? null);
  }

  @Patch('users/:id')
  update(
    @CurrentUser() user: ProjectsUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateAdminUserDto,
    @Req() req: Request,
  ) {
    return this.users.update(this.only(user), id, dto, req.ip ?? null);
  }

  @Post('users/:id/block')
  @HttpCode(200)
  block(@CurrentUser() user: ProjectsUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.users.block(this.only(user), id, req.ip ?? null);
  }

  @Post('users/:id/unblock')
  @HttpCode(200)
  unblock(@CurrentUser() user: ProjectsUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.users.unblock(this.only(user), id, req.ip ?? null);
  }

  @Post('users/:id/unlock')
  @HttpCode(200)
  unlock(@CurrentUser() user: ProjectsUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.users.unlock(this.only(user), id, req.ip ?? null);
  }

  @Post('users/:id/reset-2fa')
  @HttpCode(200)
  resetMfa(@CurrentUser() user: ProjectsUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.users.resetMfa(this.only(user), id, req.ip ?? null);
  }

  /** A new temporary password — in the answer once. */
  @Post('users/:id/reset-password')
  @HttpCode(200)
  resetPassword(@CurrentUser() user: ProjectsUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.users.resetPassword(this.only(user), id, req.ip ?? null);
  }

  @Get('activity')
  activity(@CurrentUser() user: ProjectsUser, @Query() query: AdminActivityQuery) {
    this.only(user);
    return this.admin.activity(query);
  }
}
