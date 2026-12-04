import { Transform } from 'class-transformer';
import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const trimLower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const EMAIL = 'Вкажіть email у форматі name@company.ua';

export class LoginDto {
  @Transform(trimLower)
  @IsEmail({}, { message: EMAIL })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  email: string;

  @IsString({ message: 'Вкажіть пароль' })
  @MinLength(1, { message: 'Вкажіть пароль' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  password: string;
}

export class TicketDto {
  @IsString({ message: 'Увійдіть ще раз' })
  @MaxLength(2000)
  ticket: string;
}

export class CodeDto extends TicketDto {
  @IsString({ message: 'Вкажіть код' })
  @MinLength(1, { message: 'Вкажіть код' })
  @MaxLength(20, { message: 'Код — 6 цифр або резервний XXXX-XXXX' })
  code: string;
}

export class ChangePasswordDto {
  @IsString({ message: 'Вкажіть поточний пароль' })
  @MaxLength(200)
  currentPassword: string;

  @IsString({ message: 'Вкажіть новий пароль' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  newPassword: string;
}

export class ForgotDto {
  @Transform(trimLower)
  @IsEmail({}, { message: EMAIL })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  email: string;
}

export class TokenDto {
  @IsString({ message: 'Посилання неповне — відкрийте його з листа ще раз' })
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'Посилання неповне — відкрийте його з листа ще раз' })
  token: string;
}

export class ResetDto extends TokenDto {
  @IsString({ message: 'Вкажіть новий пароль' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  password: string;
}

export class AcceptInviteDto extends ResetDto {
  @Transform(trim)
  @IsString({ message: 'Вкажіть прізвище та ім’я' })
  @MinLength(3, { message: 'Вкажіть прізвище та ім’я' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  fullName: string;
}

export class SignupDto {
  @Transform(trim)
  @IsString({ message: 'Вкажіть назву компанії' })
  @MinLength(2, { message: 'Вкажіть назву компанії' })
  @MaxLength(300, { message: 'Не довше 300 символів' })
  companyName: string;

  @Transform(trim)
  @Matches(/^(\d{8}|\d{10})$/, { message: 'Код — 8 цифр ЄДРПОУ або 10 цифр РНОКПП підприємця' })
  edrpou: string;

  @Transform(trim)
  @IsString({ message: 'Вкажіть прізвище та ім’я' })
  @MinLength(3, { message: 'Вкажіть прізвище та ім’я' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  fullName: string;

  @Transform(trimLower)
  @IsEmail({}, { message: EMAIL })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  email: string;

  @IsString({ message: 'Вкажіть пароль' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  password: string;
}

/** POST api/auth/login/password — the own password instead of the temporary one (the first sign-in). */
export class PasswordStepDto extends TicketDto {
  @IsString({ message: 'Вкажіть новий пароль' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  newPassword: string;
}
