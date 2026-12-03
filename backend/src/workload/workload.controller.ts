import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/auth.decorators.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import { PeopleReportDto, WeekHoursDto, WorkloadQueryDto } from './workload.dto.js';
import { WorkloadService } from './workload.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });
const attachment = (name: string) => `attachment; filename*=UTF-8''${encodeURIComponent(name)}`;

@Controller()
export class WorkloadController {
  constructor(private readonly workload: WorkloadService) {}

  /** The Gantt chart of the projects and the load of the people. */
  @Get('workload')
  view(@CurrentUser() user: ProjectsUser, @Query() query: WorkloadQueryDto) {
    return this.workload.view(user, query);
  }

  @Get('workload/export')
  async export(@CurrentUser() user: ProjectsUser, @Query() query: WorkloadQueryDto) {
    const { file, name } = await this.workload.exportXlsx(user, query);
    return new StreamableFile(file, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: attachment(name),
    });
  }

  @Patch('workload/people/:id')
  weekHours(@CurrentUser() user: ProjectsUser, @Param('id', uuid) id: string, @Body() dto: WeekHoursDto) {
    return this.workload.setWeekHours(user, id, dto.weekHours);
  }

  /** Whom the PDF «дашборд працівника» may be about. */
  @Get('reports/people')
  people(@CurrentUser() user: ProjectsUser) {
    return this.workload.reportPeople(user);
  }

  @Post('reports/people/pdf')
  @HttpCode(200)
  async report(@CurrentUser() user: ProjectsUser, @Body() dto: PeopleReportDto) {
    const { file, name } = await this.workload.peopleReport(user, dto);
    return new StreamableFile(file, { type: 'application/pdf', disposition: attachment(name) });
  }
}
