import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import type { DigestCadence, NotifyCadence } from '../shared/interfaces/notification.interface.js';

class NotifyEventsDto {
  @IsOptional() @IsBoolean() assigned?: boolean;
  @IsOptional() @IsBoolean() comment?: boolean;
  @IsOptional() @IsBoolean() status?: boolean;
  @IsOptional() @IsBoolean() due?: boolean;
  @IsOptional() @IsBoolean() estimate?: boolean;
  @IsOptional() @IsBoolean() details?: boolean;
  @IsOptional() @IsBoolean() created?: boolean;
}

/** PUT api/notifications/settings — only what changes. */
export class UpdateNotificationSettingsDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => NotifyEventsDto)
  events?: NotifyEventsDto;

  @IsOptional()
  @IsIn(['instant', 'hourly', 'daily'], { message: 'Одразу, раз на годину або раз на день' })
  cadence?: NotifyCadence;

  @IsOptional()
  @IsBoolean({ message: 'Так або ні' })
  quietNights?: boolean;

  @IsOptional()
  @IsIn(['weekly', 'daily', 'off'], { message: 'Щотижня, щодня або не надсилати' })
  digest?: DigestCadence;

  @IsOptional()
  @IsBoolean({ message: 'Так або ні' })
  muted?: boolean;
}

/** POST api/notifications/unsubscribe — the token of a link of a letter (also ?t= for the one-click header). */
export class UnsubscribeDto {
  @IsOptional()
  @IsString()
  @MaxLength(600)
  t?: string;

  /** «One-Click» — what a mail client posts by RFC 8058. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  'List-Unsubscribe'?: string;
}
