import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { INDUSTRIES } from '../projects/industry.constants.js';
import {
  ADMIN_ACCOUNT_ROLES,
  ADMIN_ACTIVITY_MAX_LIMIT,
  ADMIN_SEARCH_MAX,
  ADMIN_USER_STATUSES,
  ADMIN_USERS_MAX_LIMIT,
} from './admin.constants.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimLower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
/** An empty value of a query (?companyId=) — as if not given. */
const emptyToUndefined = ({ value }: { value: unknown }) => (value === '' ? undefined : value);
const ROLE_MESSAGE = 'Оберіть роль';
const COMPANY_MESSAGE = 'Оберіть компанію';

/** GET api/admin/users?search=&companyId=&role=&status=&limit=&offset= */
export class AdminUsersQuery {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(ADMIN_SEARCH_MAX, { message: `Не довше ${ADMIN_SEARCH_MAX} символів` })
  search?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('all', { message: COMPANY_MESSAGE })
  companyId?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(ADMIN_ACCOUNT_ROLES, { message: ROLE_MESSAGE })
  role?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(ADMIN_USER_STATUSES, { message: 'Невідомий стан' })
  status?: (typeof ADMIN_USER_STATUSES)[number];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ADMIN_USERS_MAX_LIMIT)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

/** GET api/admin/activity?companyId=&limit= */
export class AdminActivityQuery {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('all', { message: COMPANY_MESSAGE })
  companyId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ADMIN_ACTIVITY_MAX_LIMIT)
  limit?: number;
}

/** POST api/admin/users — a new account: the temporary password is made by the server and shown once. */
export class CreateAdminUserDto {
  @Transform(trimLower)
  @IsEmail({}, { message: 'Вкажіть email у форматі name@company.ua' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  email: string;

  @Transform(trim)
  @IsString({ message: 'Вкажіть прізвище та ім’я' })
  @MinLength(3, { message: 'Вкажіть прізвище та ім’я' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  fullName: string;

  @IsIn(ADMIN_ACCOUNT_ROLES, { message: ROLE_MESSAGE })
  role: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID('all', { message: COMPANY_MESSAGE })
  legalEntityId?: string | null;
}

/** PATCH api/admin/users/:id — the name, the role, the company. */
export class UpdateAdminUserDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Вкажіть прізвище та ім’я' })
  @MinLength(3, { message: 'Вкажіть прізвище та ім’я' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  fullName?: string;

  @IsOptional()
  @IsIn(ADMIN_ACCOUNT_ROLES, { message: ROLE_MESSAGE })
  role?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID('all', { message: COMPANY_MESSAGE })
  legalEntityId?: string | null;
}

/** PATCH api/admin/companies/:id — the requisites of a company (its code stays: the portal knows it by it). */
export class UpdateAdminCompanyDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Вкажіть назву компанії' })
  @MinLength(2, { message: 'Вкажіть назву компанії' })
  @MaxLength(300, { message: 'Не довше 300 символів' })
  name?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200, { message: 'Не довше 200 символів' })
  headName?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100, { message: 'Не довше 100 символів' })
  headPosition?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300, { message: 'Не довше 300 символів' })
  address?: string;

  @IsOptional()
  @IsIn(INDUSTRIES, { message: 'Оберіть, як працює компанія' })
  industry?: string;
}
