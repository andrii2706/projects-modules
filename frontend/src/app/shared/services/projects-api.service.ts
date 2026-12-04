import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { COMPANY_HEADER } from '../constants/admin.constants';
import { CompanyScopeService } from './company-scope.service';
import type {
  BoardView,
  ChecklistItemView,
  ColumnChanges,
  CommentView,
  CreateIssueForm,
  CreateProjectForm,
  HomeView,
  IssueCard,
  IssueChanges,
  IssueView,
  MemberRole,
  PersonItem,
  ProjectChanges,
  ProjectListItem,
  ProjectMembersView,
  ProjectView,
  WorkloadView,
  WorklogForm,
  WorklogsView,
  CompanyView,
} from '../interfaces/project.interface';
import type { Industry } from '../interfaces/industry.interface';
import type { ReportPerson } from '../interfaces/report.interface';

import type { DashboardView } from '../interfaces/dashboard.interface';
import type {
  NotificationSettingsChanges,
  NotificationSettingsView,
  UnsubscribeResult,
} from '../interfaces/notification.interface';

const k = (key: string) => encodeURIComponent(key);

/** The calls of the pages — each page asks for what it shows once (SSR embeds the answers into the page). */
@Injectable({ providedIn: 'root' })
export class ProjectsApiService {
  private readonly http = inject(HttpClient);
  private readonly scope = inject(CompanyScopeService);

  company() {
    return firstValueFrom(this.http.get<CompanyView>('api/company'));
  }

  setIndustry(industry: Industry) {
    return firstValueFrom(this.http.patch<CompanyView>('api/company', { industry }));
  }

  home(): Promise<HomeView> {
    return firstValueFrom(this.http.get<HomeView>('api/home'));
  }

  /** The dashboard of a lead: a project and a person to look at (empty — all), the period in days. */
  dashboard(filter: { project: string; assignee: string; days: number }): Promise<DashboardView> {
    let params = new HttpParams().set('days', filter.days);
    if (filter.project) params = params.set('project', filter.project);
    if (filter.assignee) params = params.set('assignee', filter.assignee);
    return firstValueFrom(this.http.get<DashboardView>('api/dashboard', { params }));
  }

  /** The colleagues; of the company of a project (the main administrator has none of his own). */
  people(projectKey?: string): Promise<PersonItem[]> {
    return firstValueFrom(this.http.get<PersonItem[]>('api/people', this.companyOf(projectKey)));
  }

  projects(): Promise<ProjectListItem[]> {
    return firstValueFrom(this.http.get<ProjectListItem[]>('api/projects'));
  }

  /** A new project; the main administrator names the company it belongs to. */
  createProject(form: CreateProjectForm, companyId?: string | null): Promise<ProjectView> {
    const options = companyId ? { headers: { [COMPANY_HEADER]: companyId } } : {};
    return firstValueFrom(this.http.post<ProjectView>('api/projects', form, options));
  }

  /** The header naming the company of a project for a request of the main administrator (none for the others). */
  private companyOf(projectKey: string | undefined) {
    const company = projectKey && this.scope.active() ? this.scope.companyOfKey(projectKey) : null;
    return company ? { headers: { [COMPANY_HEADER]: company } } : {};
  }

  project(key: string): Promise<ProjectView> {
    return firstValueFrom(this.http.get<ProjectView>(`api/projects/${k(key)}`));
  }

  updateProject(key: string, changes: ProjectChanges): Promise<ProjectView> {
    return firstValueFrom(this.http.patch<ProjectView>(`api/projects/${k(key)}`, changes));
  }

  star(key: string, on: boolean): Promise<{ starred: boolean }> {
    const url = `api/projects/${k(key)}/star`;
    return firstValueFrom(
      on
        ? this.http.put<{ starred: boolean }>(url, {})
        : this.http.delete<{ starred: boolean }>(url),
    );
  }

  addColumn(key: string, form: Required<Pick<ColumnChanges, 'name' | 'category'>> & ColumnChanges) {
    return firstValueFrom(this.http.post<ProjectView>(`api/projects/${k(key)}/columns`, form));
  }

  updateColumn(key: string, id: string, changes: ColumnChanges): Promise<ProjectView> {
    return firstValueFrom(
      this.http.patch<ProjectView>(`api/projects/${k(key)}/columns/${id}`, changes),
    );
  }

  /** `moveTo` — the column that takes the issues of the removed one. */
  removeColumn(key: string, id: string, moveTo?: string): Promise<ProjectView> {
    const params = moveTo ? new HttpParams().set('moveTo', moveTo) : undefined;
    return firstValueFrom(
      this.http.delete<ProjectView>(`api/projects/${k(key)}/columns/${id}`, { params }),
    );
  }

  board(key: string, q = ''): Promise<BoardView> {
    const params = q.trim() ? new HttpParams().set('q', q.trim()) : undefined;
    return firstValueFrom(this.http.get<BoardView>(`api/projects/${k(key)}/board`, { params }));
  }

  createIssue(key: string, form: CreateIssueForm): Promise<IssueView> {
    return firstValueFrom(this.http.post<IssueView>(`api/projects/${k(key)}/issues`, form));
  }

  issue(ref: string): Promise<IssueView> {
    return firstValueFrom(this.http.get<IssueView>(`api/issues/${k(ref)}`));
  }

  updateIssue(ref: string, changes: IssueChanges): Promise<IssueView> {
    return firstValueFrom(this.http.patch<IssueView>(`api/issues/${k(ref)}`, changes));
  }

  moveIssue(ref: string, columnId: string, index: number): Promise<IssueCard> {
    return firstValueFrom(
      this.http.post<IssueCard>(`api/issues/${k(ref)}/move`, { columnId, index }),
    );
  }

  removeIssue(ref: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`api/issues/${k(ref)}`));
  }

  addComment(ref: string, body: string): Promise<CommentView> {
    return firstValueFrom(this.http.post<CommentView>(`api/issues/${k(ref)}/comments`, { body }));
  }

  editComment(ref: string, id: string, body: string): Promise<CommentView> {
    return firstValueFrom(
      this.http.patch<CommentView>(`api/issues/${k(ref)}/comments/${id}`, { body }),
    );
  }

  removeComment(ref: string, id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`api/issues/${k(ref)}/comments/${id}`));
  }

  addItem(ref: string, text: string): Promise<ChecklistItemView[]> {
    return firstValueFrom(
      this.http.post<ChecklistItemView[]>(`api/issues/${k(ref)}/checklist`, { text }),
    );
  }

  updateItem(ref: string, id: string, changes: { text?: string; done?: boolean }) {
    return firstValueFrom(
      this.http.patch<ChecklistItemView[]>(`api/issues/${k(ref)}/checklist/${id}`, changes),
    );
  }

  removeItem(ref: string, id: string): Promise<ChecklistItemView[]> {
    return firstValueFrom(
      this.http.delete<ChecklistItemView[]>(`api/issues/${k(ref)}/checklist/${id}`),
    );
  }

  // ── the access to a project ──
  members(key: string): Promise<ProjectMembersView> {
    return firstValueFrom(this.http.get<ProjectMembersView>(`api/projects/${k(key)}/members`));
  }

  addMembers(key: string, accountIds: string[], role: MemberRole): Promise<ProjectMembersView> {
    return firstValueFrom(
      this.http.post<ProjectMembersView>(`api/projects/${k(key)}/members`, { accountIds, role }),
    );
  }

  updateMember(key: string, id: string, role: MemberRole): Promise<ProjectMembersView> {
    return firstValueFrom(
      this.http.patch<ProjectMembersView>(`api/projects/${k(key)}/members/${id}`, { role }),
    );
  }

  removeMember(key: string, id: string): Promise<ProjectMembersView> {
    return firstValueFrom(
      this.http.delete<ProjectMembersView>(`api/projects/${k(key)}/members/${id}`),
    );
  }

  // ── the letters ──
  watch(ref: string, watching: boolean): Promise<{ watching: boolean }> {
    return firstValueFrom(
      this.http.put<{ watching: boolean }>(`api/issues/${k(ref)}/watch`, { watching }),
    );
  }

  notificationSettings(): Promise<NotificationSettingsView> {
    return firstValueFrom(this.http.get<NotificationSettingsView>('api/notifications/settings'));
  }

  saveNotificationSettings(
    changes: NotificationSettingsChanges,
  ): Promise<NotificationSettingsView> {
    return firstValueFrom(
      this.http.put<NotificationSettingsView>('api/notifications/settings', changes),
    );
  }

  /** A link of a letter: works without signing in. */
  unsubscribe(token: string): Promise<UnsubscribeResult> {
    return firstValueFrom(
      this.http.post<UnsubscribeResult>('api/notifications/unsubscribe', { t: token }),
    );
  }

  // ── time ──────────────────────────────────────────────────────────────────

  worklogs(ref: string, children = true): Promise<WorklogsView> {
    return firstValueFrom(
      this.http.get<WorklogsView>(`api/issues/${k(ref)}/worklogs`, { params: { children } }),
    );
  }

  addWorklog(ref: string, form: WorklogForm): Promise<WorklogsView> {
    return firstValueFrom(this.http.post<WorklogsView>(`api/issues/${k(ref)}/worklogs`, form));
  }

  updateWorklog(ref: string, id: string, changes: Partial<WorklogForm>): Promise<WorklogsView> {
    return firstValueFrom(
      this.http.patch<WorklogsView>(`api/issues/${k(ref)}/worklogs/${id}`, changes),
    );
  }

  removeWorklog(ref: string, id: string): Promise<WorklogsView> {
    return firstValueFrom(this.http.delete<WorklogsView>(`api/issues/${k(ref)}/worklogs/${id}`));
  }

  /** The Gantt chart and the load of the people. */
  workload(
    filter: { from?: string; to?: string; projects?: string[] } = {},
  ): Promise<WorkloadView> {
    let params = new HttpParams();
    if (filter.from) params = params.set('from', filter.from);
    if (filter.to) params = params.set('to', filter.to);
    if (filter.projects?.length) params = params.set('projects', filter.projects.join(','));
    return firstValueFrom(this.http.get<WorkloadView>('api/workload', { params }));
  }

  /** The address of the workbook of the chart (downloaded by the file service). */
  workloadExportUrl(filter: { from?: string; to?: string; projects?: string[] } = {}): string {
    const params = new URLSearchParams();
    if (filter.from) params.set('from', filter.from);
    if (filter.to) params.set('to', filter.to);
    if (filter.projects?.length) params.set('projects', filter.projects.join(','));
    return `api/workload/export${params.size ? `?${params.toString()}` : ''}`;
  }

  setWeekHours(id: string, weekHours: number): Promise<{ id: string; weekHours: number }> {
    return firstValueFrom(
      this.http.patch<{ id: string; weekHours: number }>(`api/workload/people/${id}`, {
        weekHours,
      }),
    );
  }

  reportPeople(): Promise<ReportPerson[]> {
    return firstValueFrom(this.http.get<ReportPerson[]>('api/reports/people'));
  }

  /** The PDF «дашборд працівника»: the file and its name. */
  async peopleReport(form: { from: string; to: string; people: string[]; projects?: string[] }) {
    const res = await firstValueFrom(
      this.http.post('api/reports/people/pdf', form, { responseType: 'blob', observe: 'response' }),
    );
    return { blob: res.body!, disposition: res.headers.get('Content-Disposition') };
  }

  /** A file of the API (the workbook of the chart): the blob and its name. */
  async file(url: string) {
    const res = await firstValueFrom(
      this.http.get(url, { responseType: 'blob', observe: 'response' }),
    );
    return { blob: res.body!, disposition: res.headers.get('Content-Disposition') };
  }
}
