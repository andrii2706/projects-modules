import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { COLOR_PATTERN, ISSUE_PRIORITIES, ISSUE_REF_PATTERN, ISSUE_TYPES } from '../projects/projects.constants.js';
import type { IssuePriority, IssueType } from '../shared/interfaces/project.interface.js';
import { STORY_POINTS } from './utils/time.utils.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const SP_MSG = 'Story points — 0, 1, 2, 3, 5, 8, 13 або 21';
const MAX_ESTIMATE = 480_000;
const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const upper = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));
const given = (field: string) => ValidateIf((o: Record<string, unknown>) => o[field] !== undefined);
/** '' means «none». */
const emptyToNull = () => Transform(({ value }) => (value === '' ? null : value));
const LABEL_MSG = 'Мітка — до 30 символів';

export class CreateIssueDto {
  @IsString({ message: 'Вкажіть назву задачі' })
  @trim()
  @MinLength(1, { message: 'Вкажіть назву задачі' })
  @MaxLength(255, { message: 'Не більше 255 символів' })
  title: string;

  @IsOptional()
  @IsIn(ISSUE_TYPES, { message: 'Невідомий тип задачі' })
  type?: IssueType;

  /** The column it starts in; absent — the first column of the board. */
  @IsOptional()
  @IsUUID('4', { message: 'Некоректна колонка' })
  columnId?: string;

  /** true — the top of the column (a card added at the top), otherwise the bottom. */
  @IsOptional()
  @IsBoolean()
  top?: boolean;

  @IsOptional()
  @IsIn(ISSUE_PRIORITIES, { message: 'Невідомий пріоритет' })
  priority?: IssuePriority;

  @IsOptional()
  @emptyToNull()
  @IsUUID('4', { message: 'Некоректний виконавець' })
  assigneeId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20000, { message: 'Опис — не більше 20 000 символів' })
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10, { message: 'Не більше 10 міток' })
  @IsString({ each: true })
  @MaxLength(30, { each: true, message: LABEL_MSG })
  labels?: string[];

  @IsOptional()
  @IsIn(STORY_POINTS, { message: SP_MSG })
  storyPoints?: number | null;

  /** The estimate in hours, in minutes. */
  @IsOptional()
  @IsInt({ message: 'Оцінка в годинах — ціле число хвилин' })
  @Min(0, { message: 'Оцінка — від 0' })
  @Max(MAX_ESTIMATE, { message: 'Оцінка — не більше 1000 днів' })
  estimateMinutes?: number | null;

  @IsOptional()
  @emptyToNull()
  @Matches(DATE, { message: 'Дата — у форматі РРРР-ММ-ДД' })
  startDate?: string | null;

  @IsOptional()
  @emptyToNull()
  @Matches(TIME, { message: 'Година — ГГ:ХХ' })
  startTime?: string | null;

  @IsOptional()
  @emptyToNull()
  @Matches(TIME, { message: 'Година — ГГ:ХХ' })
  dueTime?: string | null;

  @IsOptional()
  @emptyToNull()
  @Matches(DATE, { message: 'Дата — у форматі РРРР-ММ-ДД' })
  dueDate?: string | null;

  /** The epic or the parent issue: «ПВ-12». */
  @IsOptional()
  @emptyToNull()
  @upper()
  @Matches(ISSUE_REF_PATTERN, { message: 'Батьківська задача — ключ на кшталт ПВ-12' })
  parentKey?: string | null;
}

export class UpdateIssueDto {
  @given('title')
  @IsString({ message: 'Вкажіть назву задачі' })
  @trim()
  @MinLength(1, { message: 'Вкажіть назву задачі' })
  @MaxLength(255, { message: 'Не більше 255 символів' })
  title?: string;

  @given('type')
  @IsIn(ISSUE_TYPES, { message: 'Невідомий тип задачі' })
  type?: IssueType;

  @given('priority')
  @IsIn(ISSUE_PRIORITIES, { message: 'Невідомий пріоритет' })
  priority?: IssuePriority;

  @IsOptional()
  @emptyToNull()
  @IsUUID('4', { message: 'Некоректний виконавець' })
  assigneeId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20000, { message: 'Опис — не більше 20 000 символів' })
  description?: string | null;

  @given('labels')
  @IsArray({ message: 'Мітки — список' })
  @ArrayMaxSize(10, { message: 'Не більше 10 міток' })
  @IsString({ each: true })
  @MaxLength(30, { each: true, message: LABEL_MSG })
  labels?: string[];

  @IsOptional()
  @IsIn(STORY_POINTS, { message: SP_MSG })
  storyPoints?: number | null;

  /** The estimate in hours, in minutes. */
  @IsOptional()
  @IsInt({ message: 'Оцінка в годинах — ціле число хвилин' })
  @Min(0, { message: 'Оцінка — від 0' })
  @Max(MAX_ESTIMATE, { message: 'Оцінка — не більше 1000 днів' })
  estimateMinutes?: number | null;

  @IsOptional()
  @emptyToNull()
  @Matches(DATE, { message: 'Дата — у форматі РРРР-ММ-ДД' })
  startDate?: string | null;

  @IsOptional()
  @emptyToNull()
  @Matches(TIME, { message: 'Година — ГГ:ХХ' })
  startTime?: string | null;

  @IsOptional()
  @emptyToNull()
  @Matches(TIME, { message: 'Година — ГГ:ХХ' })
  dueTime?: string | null;

  @IsOptional()
  @emptyToNull()
  @Matches(DATE, { message: 'Дата — у форматі РРРР-ММ-ДД' })
  dueDate?: string | null;

  /** «Залишилось» by hand; null — the estimate minus the time logged again. */
  @IsOptional()
  @IsInt({ message: 'Залишок — ціле число хвилин' })
  @Min(0, { message: 'Залишок — від 0' })
  @Max(MAX_ESTIMATE, { message: 'Залишок — не більше 1000 днів' })
  remainingMinutes?: number | null;

  @IsOptional()
  @emptyToNull()
  @Matches(COLOR_PATTERN, { message: 'Колір — #RRGGBB' })
  cover?: string | null;

  @IsOptional()
  @emptyToNull()
  @upper()
  @Matches(ISSUE_REF_PATTERN, { message: 'Батьківська задача — ключ на кшталт ПВ-12' })
  parentKey?: string | null;
}

/** A card dropped on the board: the column and its place in it (from 0, among the other cards). */
export class MoveIssueDto {
  @IsUUID('4', { message: 'Некоректна колонка' })
  columnId: string;

  @IsInt({ message: 'Місце — ціле число' })
  @Min(0, { message: 'Місце — від 0' })
  index: number;
}

export class CommentDto {
  @IsString({ message: 'Напишіть коментар' })
  @trim()
  @MinLength(1, { message: 'Напишіть коментар' })
  @MaxLength(10000, { message: 'Не більше 10 000 символів' })
  body: string;
}

export class ChecklistItemDto {
  @IsString({ message: 'Вкажіть пункт' })
  @trim()
  @MinLength(1, { message: 'Вкажіть пункт' })
  @MaxLength(300, { message: 'Не більше 300 символів' })
  text: string;
}

export class UpdateChecklistItemDto {
  @given('text')
  @IsString({ message: 'Вкажіть пункт' })
  @trim()
  @MinLength(1, { message: 'Вкажіть пункт' })
  @MaxLength(300, { message: 'Не більше 300 символів' })
  text?: string;

  @given('done')
  @IsBoolean({ message: 'Так або ні' })
  done?: boolean;
}

export class BoardQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

/** PUT api/issues/:ref/watch */
export class WatchDto {
  @IsBoolean({ message: 'Так або ні' })
  watching: boolean;
}

/** POST api/issues/:ref/worklogs — time spent: how long, when it started (Kyiv), what was done (optional). */
export class CreateWorklogDto {
  @IsInt({ message: 'Вкажіть, скільки часу витрачено' })
  @Min(1, { message: 'Щонайменше 1 хвилина' })
  @Max(14400, { message: 'Не більше 10 днів одним записом' })
  minutes: number;

  @Matches(DATE, { message: 'Дата — у форматі РРРР-ММ-ДД' })
  date: string;

  @Matches(TIME, { message: 'Година — ГГ:ХХ' })
  time: string;

  @IsOptional()
  @IsString()
  @trim()
  @MaxLength(2000, { message: 'Не більше 2000 символів' })
  comment?: string;

  /** «Залишилось» after this record, set by hand; absent — counted. */
  @IsOptional()
  @IsInt({ message: 'Залишок — ціле число хвилин' })
  @Min(0, { message: 'Залишок — від 0' })
  @Max(MAX_ESTIMATE, { message: 'Залишок — не більше 1000 днів' })
  remainingMinutes?: number;
}

export class UpdateWorklogDto {
  @given('minutes')
  @IsInt({ message: 'Вкажіть, скільки часу витрачено' })
  @Min(1, { message: 'Щонайменше 1 хвилина' })
  @Max(14400, { message: 'Не більше 10 днів одним записом' })
  minutes?: number;

  @given('date')
  @Matches(DATE, { message: 'Дата — у форматі РРРР-ММ-ДД' })
  date?: string;

  @given('time')
  @Matches(TIME, { message: 'Година — ГГ:ХХ' })
  time?: string;

  @IsOptional()
  @IsString()
  @trim()
  @MaxLength(2000, { message: 'Не більше 2000 символів' })
  comment?: string | null;
}

/** GET api/issues/:ref/worklogs?children=true — with the work of the child issues. */
export class WorklogQueryDto {
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  children?: boolean;
}
