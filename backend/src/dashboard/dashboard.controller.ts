import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/auth.decorators.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import { DashboardQuery } from './dashboard.dto.js';
import { DashboardService } from './dashboard.service.js';

@Controller()
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** The projects of the lead by stages, the people by projects, the trend and what needs attention. */
  @Get('dashboard')
  view(@CurrentUser() user: ProjectsUser, @Query() query: DashboardQuery) {
    return this.dashboard.view(user, query);
  }
}
