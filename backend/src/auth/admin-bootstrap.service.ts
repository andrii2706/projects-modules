import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { loadEnv } from '../config/env.js';
import { ADMIN_ROLE } from './auth.constants.js';
import { Account } from './entities/account.entity.js';

/**
 * ADMIN_EMAIL: the main administrator of this module. At the start his account is made if there is none — without
 * a password (none ever lives in the settings): he sets it by «Забули пароль?» on the sign-in page (a letter with a
 * link), then sets up the code from the phone. An email that belongs to a person of a company is never turned into
 * the main administrator.
 */
@Injectable()
export class AdminBootstrap implements OnApplicationBootstrap {
  private readonly log = new Logger('Admin');
  private readonly env = loadEnv();

  constructor(
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    private readonly audit: AuditService,
  ) {}

  async onApplicationBootstrap() {
    const email = this.env.adminEmail;
    if (!email) return;
    const holder = await this.accounts.createQueryBuilder('a').where('lower(a.email) = :email', { email }).getOne();
    if (holder) {
      if (holder.role !== ADMIN_ROLE) {
        this.log.warn(`ADMIN_EMAIL belongs to account ${holder.id} of a company — it stays as it is`);
      }
      return;
    }
    const account = await this.accounts.save(
      this.accounts.create({
        id: randomUUID(),
        portalUserId: null,
        email,
        fullName: 'Головний адміністратор',
        role: ADMIN_ROLE,
        legalEntityId: null,
        isActive: true,
      }),
    );
    await this.audit.record({ id: account.id, legalEntityId: null }, 'ADMIN_CREATE', 'account', account.id, ['role']);
    this.log.log(
      `Main administrator account ${account.id} created (ADMIN_EMAIL) — the password is set by «Забули пароль?»`,
    );
  }
}
