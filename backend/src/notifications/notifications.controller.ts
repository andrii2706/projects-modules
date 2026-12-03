import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
  Post,
  Put,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { CurrentUser, Public } from '../common/decorators/auth.decorators.js';
import { loadEnv } from '../config/env.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import { UnsubscribeDto, UpdateNotificationSettingsDto } from './notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

@Controller()
export class NotificationsController {
  private readonly env = loadEnv();

  constructor(private readonly notifications: NotificationsService) {}

  @Get('notifications/settings')
  settings(@CurrentUser() user: ProjectsUser) {
    return this.notifications.settings(user);
  }

  @Put('notifications/settings')
  save(@CurrentUser() user: ProjectsUser, @Body() dto: UpdateNotificationSettingsDto) {
    return this.notifications.saveSettings(user, dto);
  }

  /**
   * The links of the letters, without signing in: the page «Відписка» sends the token in the body; a mail client
   * («List-Unsubscribe-Post: One-Click») — in ?t=. The token is signed and names only one person.
   */
  @Public()
  @Post('notifications/unsubscribe')
  @HttpCode(200)
  unsubscribe(@Query() query: UnsubscribeDto, @Body() body: UnsubscribeDto) {
    return this.notifications.unsubscribe(body?.t || query.t || '');
  }

  /** NOTIFY_TICK=external: Cloud Scheduler calls this every minute with the header X-Notify-Token. */
  @Public()
  @Post('internal/notifications/tick')
  @HttpCode(200)
  async tick(@Headers('x-notify-token') token: string | undefined) {
    if (this.env.notifyTick !== 'external') throw new NotFoundException();
    const want = Buffer.from(this.env.notifyTickToken);
    const got = Buffer.from(token ?? '');
    if (got.length !== want.length || !timingSafeEqual(got, want)) throw new UnauthorizedException();
    return (await this.notifications.tick()) ?? { busy: true };
  }
}
