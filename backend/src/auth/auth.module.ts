import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccessModule } from '../access/access.module.js';
import { AccountsService } from './accounts.service.js';
import { AdminBootstrap } from './admin-bootstrap.service.js';
import { AuthController } from './auth.controller.js';
import { AccessInvitation } from './entities/access-invitation.entity.js';
import { PasswordReset } from './entities/password-reset.entity.js';
import { SignupRequest } from './entities/signup-request.entity.js';
import { LoginService } from './login.service.js';
import { PublicLimiter } from './public-limiter.service.js';
import { Account } from './entities/account.entity.js';
import { LegalEntity } from './entities/legal-entity.entity.js';
import { UsedTicket } from './entities/used-ticket.entity.js';
import { SessionGuard } from './session.guard.js';
import { SessionService } from './session.service.js';
import { TicketLedger } from './ticket-ledger.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Account, LegalEntity, UsedTicket, SignupRequest, PasswordReset, AccessInvitation]),
    AccessModule,
  ],
  controllers: [AuthController],
  providers: [
    SessionService,
    TicketLedger,
    LoginService,
    AccountsService,
    PublicLimiter,
    AdminBootstrap,
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
  exports: [SessionService],
})
export class AuthModule {}
