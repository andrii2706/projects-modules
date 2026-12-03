import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import { AuditLog } from './audit-log.entity.js';

/** The journal of changes: who, what, which record, which fields — never the values. */
@Injectable()
export class AuditService {
  private readonly log = new Logger('Audit');

  constructor(@InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>) {}

  async record(
    user: Pick<ProjectsUser, 'id' | 'legalEntityId'> | null,
    action: string,
    entity: string,
    entityId: string | null,
    fields: string[] = [],
    ip: string | null = null,
    note: string | null = null,
  ) {
    try {
      await this.repo.insert({
        legalEntityId: user?.legalEntityId ?? null,
        accountId: user?.id ?? null,
        action,
        entity,
        entityId,
        fields,
        ip,
        note,
      });
    } catch (err) {
      // the journal never stops the work, but its failure is visible
      this.log.error(`audit write failed: ${(err as Error).message}`);
    }
  }
}

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([AuditLog])],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
