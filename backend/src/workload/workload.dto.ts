import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';
import { PROJECT_KEY_PATTERN } from '../projects/projects.constants.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** «ДО,ІН» or ['ДО', 'ІН'] → ['ДО', 'ІН']. */
const keys = () =>
  Transform(({ value }) =>
    (Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [])
      .map((k: string) => String(k).trim().toUpperCase())
      .filter(Boolean),
  );

/** GET api/workload?from=&to=&projects=ДО,ІН */
export class WorkloadQueryDto {
  @IsOptional()
  @Matches(DATE, { message: 'Дата — у форматі РРРР-ММ-ДД' })
  from?: string;

  @IsOptional()
  @Matches(DATE, { message: 'Дата — у форматі РРРР-ММ-ДД' })
  to?: string;

  @IsOptional()
  @keys()
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(PROJECT_KEY_PATTERN, { each: true, message: 'Некоректний ключ проєкту' })
  projects?: string[];
}

/** PATCH api/workload/people/:id — the weekly norm of a person. */
export class WeekHoursDto {
  @IsInt({ message: 'Норма — ціле число годин' })
  @Min(1, { message: 'Норма — від 1 години' })
  @Max(80, { message: 'Норма — до 80 годин на тиждень' })
  weekHours: number;
}

/** POST api/reports/people/pdf */
export class PeopleReportDto {
  @Matches(DATE, { message: 'Дата — у форматі РРРР-ММ-ДД' })
  from: string;

  @Matches(DATE, { message: 'Дата — у форматі РРРР-ММ-ДД' })
  to: string;

  @IsArray({ message: 'Оберіть працівників' })
  @ArrayMinSize(1, { message: 'Оберіть хоча б одного працівника' })
  @ArrayMaxSize(100, { message: 'Не більше 100 людей в одному звіті' })
  @IsUUID('4', { each: true, message: 'Некоректний працівник' })
  people: string[];

  @IsOptional()
  @keys()
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(PROJECT_KEY_PATTERN, { each: true, message: 'Некоректний ключ проєкту' })
  projects?: string[];
}
