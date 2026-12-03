import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import type { ProjectRole } from '../shared/interfaces/project.interface.js';
import { Project } from './entities/project.entity.js';
import { MANAGER_ROLES } from './projects.constants.js';

/** A project as the signed-in person reaches it: with what they may do in it. */
export type ReachedProject = Project & { role: ProjectRole };

/**
 * Who sees what: every query is scoped by the legal entity of the signed-in account — a project of another
 * legal entity is «not found». Inside it a project is seen by its members (and its lead, its author, the managers
 * of the legal entity), — and by no one else: a project one may not see is «not found».
 * The settings and the access: the lead or a manager. The issues: everyone but
 * a viewer; a viewer comments.
 */
@Injectable()
export class AccessService {
  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  entityOf(user: ProjectsUser): string {
    if (!user.legalEntityId) {
      throw new ForbiddenException(
        'Обліковий запис не прив’язано до юрособи — відкрийте модуль з порталу, обравши юрособу',
      );
    }
    return user.legalEntityId;
  }

  isManager(user: Pick<ProjectsUser, 'role'>): boolean {
    return MANAGER_ROLES.includes(user.role);
  }

  async project(user: ProjectsUser, key: string): Promise<ReachedProject> {
    const project = await this.projects.findOneBy({
      legalEntityId: this.entityOf(user),
      key: (key ?? '').trim().toUpperCase(),
    });
    if (!project) throw new NotFoundException('Проєкт не знайдено');
    const role = await this.roleIn(user, project);
    if (!role) throw new NotFoundException('Проєкт не знайдено');
    return Object.assign(project, { role });
  }

  /** What the person may do in the project; null — they do not see it. */
  async roleIn(
    user: Pick<ProjectsUser, 'id' | 'role'>,
    project: Pick<Project, 'id' | 'leadId' | 'createdBy'>,
  ): Promise<ProjectRole | null> {
    if (this.isManager(user)) return 'manager';
    if (project.leadId === user.id || project.createdBy === user.id) return 'lead';
    const [row] = (await this.db.query(`SELECT role FROM project_members WHERE project_id = $1 AND account_id = $2`, [
      project.id,
      user.id,
    ])) as { role: 'member' | 'viewer' }[];
    return row?.role ?? null;
  }

  /**
   * The SQL condition «the person sees the project `alias`» (empty for a manager — every project);
   * `param` — the number of the parameter that holds the id of the person.
   */
  visibleSql(user: Pick<ProjectsUser, 'role'>, alias: string, param: number): string {
    if (this.isManager(user)) return '';
    return `AND (${alias}.lead_id = $${param} OR ${alias}.created_by = $${param}
      OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = ${alias}.id AND pm.account_id = $${param}))`;
  }

  canManage(user: ProjectsUser, project: Pick<Project, 'leadId' | 'createdBy'>): boolean {
    return this.isManager(user) || project.leadId === user.id || project.createdBy === user.id;
  }

  assertManage(user: ProjectsUser, project: Pick<Project, 'leadId' | 'createdBy'>) {
    if (!this.canManage(user, project)) {
      throw new ForbiddenException('Змінювати налаштування може керівник проєкту або керівник юрособи');
    }
  }

  /** A project that is archived is read only. */
  assertOpen(project: Pick<Project, 'archivedAt'>) {
    if (project.archivedAt) throw new ForbiddenException('Проєкт в архіві — спершу поверніть його з архіву');
  }

  canEdit(project: Pick<ReachedProject, 'role'>): boolean {
    return project.role !== 'viewer';
  }

  /** Creating and changing issues: an open project and not a viewer. */
  assertWork(project: ReachedProject) {
    this.assertOpen(project);
    if (!this.canEdit(project)) {
      throw new ForbiddenException('Ви спостерігач у цьому проєкті — змінювати задачі можуть учасники');
    }
  }

  /** May this colleague take issues of the project (be its assignee): a manager, the lead, a member. */
  async canWork(project: Pick<Project, 'id' | 'leadId' | 'createdBy'>, accountId: string) {
    const [account] = (await this.db.query(`SELECT id, role FROM accounts WHERE id = $1`, [accountId])) as {
      id: string;
      role: string;
    }[];
    if (!account) return false;
    const role = await this.roleIn(account, project);
    return !!role && role !== 'viewer';
  }
}
