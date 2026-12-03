import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service.js';

/** The letters of the module — the notifications and the letters of the accounts (sign-up, new password, invitation). */
@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}
