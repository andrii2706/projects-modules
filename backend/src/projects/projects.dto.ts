import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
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
import {
  COLOR_PATTERN,
  COLUMN_CATEGORIES,
  MEMBER_ROLES,
  MEMBERS_AT_ONCE,
  PROJECT_KEY_PATTERN,
  PROJECT_TYPES,
  TEMPLATES,
} from './projects.constants.js';
import type { ColumnCategory, MemberRole, ProjectType } from '../shared/interfaces/project.interface.js';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const upper = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));
/** Given (also null) — checked; absent — left as is. */
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const emptyToNull = () => Transform(({ value }) => (value === '' ? null : value));
const given = (field: string) => ValidateIf((o: Record<string, unknown>) => o[field] !== undefined);

export class CreateProjectDto {
  @IsString({ message: 'Вкажіть назву проєкту' })
  @trim()
  @MinLength(2, { message: 'Назва — щонайменше 2 символи' })
  @MaxLength(120, { message: 'Не більше 120 символів' })
  name: string;

  @IsString({ message: 'Вкажіть ключ проєкту' })
  @upper()
  @Matches(PROJECT_KEY_PATTERN, { message: 'Ключ — 2–10 великих літер або цифр, першою — літера (ПВ, CRM2)' })
  key: string;

  @IsOptional()
  @IsIn(PROJECT_TYPES, { message: 'Невідомий вид проєкту' })
  type?: ProjectType;

  @IsOptional()
  @IsIn(Object.keys(TEMPLATES), { message: 'Невідомий шаблон' })
  template?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000, { message: 'Не більше 4000 символів' })
  description?: string;

  @IsOptional()
  @Matches(COLOR_PATTERN, { message: 'Колір — #RRGGBB' })
  color?: string;
}

export class UpdateProjectDto {
  @given('name')
  @IsString({ message: 'Вкажіть назву проєкту' })
  @trim()
  @MinLength(2, { message: 'Назва — щонайменше 2 символи' })
  @MaxLength(120, { message: 'Не більше 120 символів' })
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000, { message: 'Не більше 4000 символів' })
  description?: string | null;

  @given('color')
  @Matches(COLOR_PATTERN, { message: 'Колір — #RRGGBB' })
  color?: string;

  /** The start and the deadline: Kyiv wall time; '' / null — none. */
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
  @Matches(DATE, { message: 'Дата — у форматі РРРР-ММ-ДД' })
  deadlineDate?: string | null;

  @IsOptional()
  @emptyToNull()
  @Matches(TIME, { message: 'Година — ГГ:ХХ' })
  deadlineTime?: string | null;

  /** Reminders: so many days before the deadline (0 — on the day). */
  @given('remindDays')
  @IsArray({ message: 'Нагадування — список днів' })
  @ArrayMaxSize(5, { message: 'Не більше 5 нагадувань' })
  @IsInt({ each: true, message: 'Дні — цілі числа' })
  @Min(0, { each: true, message: 'Дні — від 0' })
  @Max(90, { each: true, message: 'Дні — до 90' })
  remindDays?: number[];

  /** null — no lead. */
  @IsOptional()
  @IsUUID('4', { message: 'Некоректний керівник' })
  leadId?: string | null;

  @given('archived')
  @IsBoolean({ message: 'Так або ні' })
  archived?: boolean;
}

/** POST api/projects/:key/members — colleagues with one role. */
export class AddMembersDto {
  @IsArray({ message: 'Оберіть людей' })
  @ArrayMinSize(1, { message: 'Оберіть людей' })
  @ArrayMaxSize(MEMBERS_AT_ONCE, { message: `Не більше ${MEMBERS_AT_ONCE} людей за раз` })
  @IsUUID('4', { each: true, message: 'Некоректний користувач' })
  accountIds: string[];

  @IsIn(MEMBER_ROLES, { message: 'Роль — учасник або спостерігач' })
  role: MemberRole;
}

/** PATCH api/projects/:key/members/:id */
export class UpdateMemberDto {
  @IsIn(MEMBER_ROLES, { message: 'Роль — учасник або спостерігач' })
  role: MemberRole;
}

export class CreateColumnDto {
  @IsString({ message: 'Вкажіть назву колонки' })
  @trim()
  @MinLength(1, { message: 'Вкажіть назву колонки' })
  @MaxLength(60, { message: 'Не більше 60 символів' })
  name: string;

  @IsIn(COLUMN_CATEGORIES, { message: 'Категорія — до виконання, у роботі або готово' })
  category: ColumnCategory;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Ліміт — ціле число' })
  @Min(1, { message: 'Ліміт — від 1' })
  @Max(999, { message: 'Ліміт — до 999' })
  wipLimit?: number | null;
}

export class UpdateColumnDto {
  @given('name')
  @IsString({ message: 'Вкажіть назву колонки' })
  @trim()
  @MinLength(1, { message: 'Вкажіть назву колонки' })
  @MaxLength(60, { message: 'Не більше 60 символів' })
  name?: string;

  @given('category')
  @IsIn(COLUMN_CATEGORIES, { message: 'Категорія — до виконання, у роботі або готово' })
  category?: ColumnCategory;

  /** null — no limit. */
  @IsOptional()
  @IsInt({ message: 'Ліміт — ціле число' })
  @Min(1, { message: 'Ліміт — від 1' })
  @Max(999, { message: 'Ліміт — до 999' })
  wipLimit?: number | null;

  /** The new place of the column, from 0. */
  @given('position')
  @IsInt({ message: 'Позиція — ціле число' })
  @Min(0, { message: 'Позиція — від 0' })
  position?: number;
}

/** DELETE a column: where its issues go (another column of the board); absent — only an empty column. */
export class RemoveColumnQuery {
  @IsOptional()
  @IsUUID('4', { message: 'Некоректна колонка' })
  moveTo?: string;
}
