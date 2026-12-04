import { Body, Controller, ForbiddenException, Get, NotFoundException, Patch, Req } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';
import { canManageAccess } from '../access/utils/access.utils.js';
import { AuditService } from '../audit/audit.service.js';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { CurrentUser } from '../common/decorators/auth.decorators.js';
import { requireEntity } from '../common/utils/entity-scope.utils.js';
import { DEFAULT_INDUSTRY, isIndustry } from '../projects/industry.constants.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import type { CompanyView } from '../shared/interfaces/project.interface.js';
import { UpdateCompanyDto } from './company.dto.js';

/**
 * «Налаштування компанії»: how the company works with projects — the words and the templates of the module follow
 * it. Everybody of the company reads it; only its heads change it (never a support access — it only looks).
 */
@Controller('company')
export class CompanyController {
  constructor(
    @InjectRepository(LegalEntity) private readonly entities: Repository<LegalEntity>,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async get(@CurrentUser() user: ProjectsUser): Promise<CompanyView> {
    return this.view(await this.entity(user));
  }

  @Patch()
  async update(@CurrentUser() user: ProjectsUser, @Body() dto: UpdateCompanyDto, @Req() req: Request) {
    if (!canManageAccess(user)) throw new ForbiddenException('Налаштування компанії змінює її керівник');
    const entity = await this.entity(user);
    if (entity.industry !== dto.industry) {
      await this.entities.update(entity.id, { industry: dto.industry });
      await this.audit.record(user, 'COMPANY_INDUSTRY', 'legal_entity', entity.id, ['industry'], req.ip ?? null);
    }
    return this.view({ ...entity, industry: dto.industry });
  }

  /** The company of the user; the main administrator names it (otherwise 409 «Оберіть компанію»). */
  private async entity(user: ProjectsUser): Promise<LegalEntity> {
    const entity = await this.entities.findOneBy({ id: requireEntity(user) });
    if (!entity) throw new NotFoundException('Компанію не знайдено');
    return entity;
  }

  private view(e: LegalEntity): CompanyView {
    return {
      name: e.name,
      edrpou: e.edrpou,
      industry: isIndustry(e.industry) ? e.industry : DEFAULT_INDUSTRY,
      industryChosen: isIndustry(e.industry),
    };
  }
}
