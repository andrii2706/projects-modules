import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../common/decorators/auth.decorators.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import { InviteDto, UpdateAccessDto } from './access.dto.js';
import { AccessService } from './access.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });

/** «Доступ»: who of the company is in this module — the heads of the company invite, change and switch off. */
@Controller('access')
export class AccessController {
  constructor(private readonly access: AccessService) {}

  @Get()
  list(@CurrentUser() user: ProjectsUser) {
    return this.access.list(user);
  }

  @Post('invitations')
  invite(@CurrentUser() user: ProjectsUser, @Body() dto: InviteDto, @Req() req: Request) {
    return this.access.invite(user, dto, req.ip ?? null);
  }

  @Delete('invitations/:id')
  @HttpCode(204)
  revoke(@CurrentUser() user: ProjectsUser, @Param('id', uuid) id: string, @Req() req: Request) {
    return this.access.revoke(user, id, req.ip ?? null);
  }

  @Patch('accounts/:id')
  update(
    @CurrentUser() user: ProjectsUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateAccessDto,
    @Req() req: Request,
  ) {
    return this.access.update(user, id, dto, req.ip ?? null);
  }
}
