import { Transform, Type } from 'class-transformer';
import { IsIn, IsOptional, IsUUID, Matches } from 'class-validator';
import { PROJECT_KEY_PATTERN } from '../projects/projects.constants.js';
import { DASHBOARD_PERIODS } from './dashboard.constants.js';

const upper = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));

/** GET /api/dashboard?project=ДО&assignee=…&days=14 */
export class DashboardQuery {
  @IsOptional()
  @upper()
  @Matches(PROJECT_KEY_PATTERN, { message: 'Некоректний ключ проєкту' })
  project?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Некоректний виконавець' })
  assignee?: string;

  @IsOptional()
  @Type(() => Number)
  @IsIn(DASHBOARD_PERIODS, { message: 'Період — 7, 14 або 30 днів' })
  days?: number;
}
