import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsOptional, MaxLength } from 'class-validator';
import { COMPANY_ROLES } from '../auth/auth.constants.js';

const ROLE_MESSAGE = 'Роль — керівник юрособи, директор або кадровик';

export class InviteDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Вкажіть email у форматі name@company.ua' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  email: string;

  @IsIn(COMPANY_ROLES, { message: ROLE_MESSAGE })
  role: string;
}

export class UpdateAccessDto {
  @IsOptional()
  @IsIn(COMPANY_ROLES, { message: ROLE_MESSAGE })
  role?: string;

  @IsOptional()
  @IsBoolean({ message: 'Так або ні' })
  isActive?: boolean;
}
