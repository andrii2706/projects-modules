import { Controller, Get, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminModule } from './admin/admin.module.js';
import { AuditModule } from './audit/audit.service.js';
import { AuthModule } from './auth/auth.module.js';
import { BillingGateModule } from './billing/billing-gate.service.js';
import { BillingModule } from './billing/billing.module.js';
import { Public } from './common/decorators/auth.decorators.js';
import { loadEnv } from './config/env.js';
import { CompanyModule } from './company/company.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { WorkloadModule } from './workload/workload.module.js';
import { MailModule } from './notifications/mail.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { buildDataSourceOptions } from './database/data-source.js';
import { IntegrationModule } from './integration/integration.module.js';
import { IssuesModule } from './issues/issues.module.js';
import { KepModule } from './kep/kep.module.js';
import { ProjectsModule } from './projects/projects.module.js';

@Controller('health')
class HealthController {
  @Public()
  @Get()
  health() {
    return { status: 'ok' };
  }
}

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: () => ({ ...buildDataSourceOptions(), migrationsRun: loadEnv().dbMigrationsRun }),
    }),
    AuditModule,
    MailModule,
    KepModule,
    BillingGateModule,
    AuthModule,
    ProjectsModule,
    IssuesModule,
    DashboardModule,
    NotificationsModule,
    WorkloadModule,
    CompanyModule,
    BillingModule,
    IntegrationModule,
    AdminModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
