import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../auth/entities/account.entity.js';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { AdminUsersService } from './admin-users.service.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';

/** The pages of the main administrator about the whole module: companies, accounts, the journal. */
@Module({
  imports: [TypeOrmModule.forFeature([Account, LegalEntity])],
  controllers: [AdminController],
  providers: [AdminService, AdminUsersService],
})
export class AdminModule {}
