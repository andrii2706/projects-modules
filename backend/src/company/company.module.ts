import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { CompanyController } from './company.controller.js';

@Module({ imports: [TypeOrmModule.forFeature([LegalEntity])], controllers: [CompanyController] })
export class CompanyModule {}
