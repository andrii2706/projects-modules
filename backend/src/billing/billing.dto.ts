import { Transform, Type } from 'class-transformer';
import {
  IsBase64,
  IsBoolean,
  IsEmail,
  IsUUID,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { MAX_INVOICE_MONTHS, MAX_PRICE, PLAN_CODES } from './billing.constants.js';
import { MAX_SIGNATURE_BASE64 } from './terms.constants.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MESSAGE = 'Дата — РРРР-ММ-ДД';
const PRICE_MESSAGE = `Сума — від 1 до ${MAX_PRICE.toLocaleString('uk-UA')} грн, до копійок`;

export class ChoosePlanDto {
  @IsIn(PLAN_CODES, { message: 'Оберіть місячний, річний тариф або Enterprise' })
  plan: string;

  /** Enterprise: what the company wants (the term, the people) — for the administrator, never in a letter. */
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Текст' })
  @MaxLength(1000, { message: 'Не довше 1000 символів' })
  note?: string;
}

export class SendInvoiceDto {
  /** To whom: an accountant who pays; empty — the heads of the company. */
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() || undefined : value))
  @IsEmail({}, { message: 'Вкажіть email у форматі name@company.ua' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  email?: string;
}

export class LinkTransactionDto {
  @IsOptional()
  @IsUUID('4', { message: 'Оберіть рахунок' })
  invoiceId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Оберіть компанію' })
  legalEntityId?: string;

  @IsOptional()
  @IsInt({ message: 'Ціле число місяців' })
  @Min(1, { message: `Від 1 до ${MAX_INVOICE_MONTHS} місяців` })
  @Max(MAX_INVOICE_MONTHS, { message: `Від 1 до ${MAX_INVOICE_MONTHS} місяців` })
  months?: number;
}

export class IgnoreTransactionDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Текст' })
  @MaxLength(300, { message: 'Не довше 300 символів' })
  note?: string;
}

export class SellerDto {
  @Transform(trim)
  @IsString({ message: 'Назва — текст' })
  @MaxLength(300, { message: 'Не довше 300 символів' })
  name: string;

  @Transform(trim)
  @Matches(/^(\d{8}|\d{10})?$/, { message: 'ЄДРПОУ — 8 цифр, РНОКПП — 10' })
  code: string;

  @Transform(trim)
  @Matches(/^(\d{10}|\d{12})?$/, { message: 'ІПН — 10 або 12 цифр' })
  ipn: string;

  @Transform(trim)
  @IsString({ message: 'Адреса — текст' })
  @MaxLength(500, { message: 'Не довше 500 символів' })
  address: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s/g, '').toUpperCase() : value))
  @Matches(/^(UA\d{27})?$/, { message: 'IBAN — UA і 27 цифр' })
  iban: string;

  @Transform(trim)
  @IsString({ message: 'Банк — текст' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  bank: string;

  @Transform(trim)
  @IsString({ message: 'Телефон — текст' })
  @MaxLength(40, { message: 'Не довше 40 символів' })
  phone: string;

  @Transform(trim)
  @Matches(/^([^\s@]+@[^\s@]+\.[^\s@]+)?$/, { message: 'Вкажіть email у форматі name@company.ua' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  email: string;

  @Transform(trim)
  @IsString({ message: 'Текст' })
  @MaxLength(300, { message: 'Не довше 300 символів' })
  taxNote: string;

  @IsBoolean({ message: 'Так або ні' })
  vatPayer: boolean;

  @Transform(trim)
  @IsString({ message: 'ПІБ — текст' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  signerName: string;

  @Transform(trim)
  @IsString({ message: 'Посада — текст' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  signerPosition: string;
}

export class BillingSettingsDto {
  @ValidateNested()
  @Type(() => SellerDto)
  seller: SellerDto;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: PRICE_MESSAGE })
  @Min(1, { message: PRICE_MESSAGE })
  @Max(MAX_PRICE, { message: PRICE_MESSAGE })
  monthlyPrice: number | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: PRICE_MESSAGE })
  @Min(1, { message: PRICE_MESSAGE })
  @Max(MAX_PRICE, { message: PRICE_MESSAGE })
  yearlyPrice: number | null;

  @Transform(trim)
  @IsString({ message: 'Назва послуги — текст' })
  @MaxLength(300, { message: 'Не довше 300 символів' })
  serviceName: string;

  @Transform(trim)
  @Matches(/^[\p{L}\d-]{0,20}$/u, { message: 'Префікс — до 20 літер, цифр або «-»' })
  invoicePrefix: string;

  @IsInt({ message: 'Ціле число днів' })
  @Min(1, { message: 'Від 1 до 60 днів' })
  @Max(60, { message: 'Від 1 до 60 днів' })
  dueDays: number;

  @IsInt({ message: 'Ціле число днів' })
  @Min(0, { message: 'Від 0 до 365 днів' })
  @Max(365, { message: 'Від 0 до 365 днів' })
  trialDays: number;
}

export class BillingRequiredDto {
  @IsBoolean({ message: 'Так або ні' })
  required: boolean;
}

export class TrialDto {
  @Matches(DATE, { message: DATE_MESSAGE })
  until: string;
}

export class VendorInvoiceDto {
  @IsInt({ message: 'Ціле число місяців' })
  @Min(1, { message: `Від 1 до ${MAX_INVOICE_MONTHS} місяців` })
  @Max(MAX_INVOICE_MONTHS, { message: `Від 1 до ${MAX_INVOICE_MONTHS} місяців` })
  months: number;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: PRICE_MESSAGE })
  @Min(1, { message: PRICE_MESSAGE })
  @Max(MAX_PRICE, { message: PRICE_MESSAGE })
  total: number;

  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Текст' })
  @MaxLength(500, { message: 'Не довше 500 символів' })
  description?: string;
}

export class PaidDto {
  @IsOptional()
  @Matches(DATE, { message: DATE_MESSAGE })
  paidAt?: string;
}

/** POST api/terms/document — the head as the statement of acceptance names him, and the address of the company. */
export class OfferDocumentDto {
  @Transform(trim)
  @IsString({ message: 'Вкажіть прізвище, ім’я та по батькові керівника' })
  @Matches(/^\S+(\s+\S+)+$/, { message: 'Вкажіть прізвище, ім’я та по батькові керівника' })
  @MaxLength(200, { message: 'Не довше 200 символів' })
  headName: string;

  @Transform(trim)
  @IsString({ message: 'Вкажіть посаду керівника' })
  @MinLength(2, { message: 'Вкажіть посаду керівника' })
  @MaxLength(100, { message: 'Не довше 100 символів' })
  headPosition: string;

  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Текст' })
  @MaxLength(300, { message: 'Не довше 300 символів' })
  address?: string;
}

/** The head's detached KEP signature (.p7s) of the statement, base64. */
export class OfferSignDto {
  @IsString({ message: 'Додайте файл підпису' })
  @IsNotEmpty({ message: 'Додайте файл підпису' })
  @IsBase64({}, { message: 'Файл підпису пошкоджено' })
  @MaxLength(MAX_SIGNATURE_BASE64, { message: 'Завеликий файл підпису' })
  signature: string;
}
