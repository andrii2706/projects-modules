import { inject, Injectable, signal } from '@angular/core';
import type { ProjectListItem } from '../interfaces/project.interface';
import { CompanyScopeService } from './company-scope.service';
import { ProjectsApiService } from './projects-api.service';

/**
 * What the side menu shows on every page: the starred projects and the project open now (its board and its
 * settings). Loaded once; a page that changes a star or a project tells it.
 */
@Injectable({ providedIn: 'root' })
export class WorkspaceService {
  private readonly api = inject(ProjectsApiService);
  /** The main administrator: the keys of the projects tell which company a request about a project names. */
  private readonly scope = inject(CompanyScopeService);
  private readonly _projects = signal<ProjectListItem[]>([]);
  private pending: Promise<void> | null = null;

  readonly projects = this._projects.asReadonly();
  /** The key of the project of the page (its board, its issue, its settings); null — none. */
  readonly current = signal<{ key: string; name: string; color: string } | null>(null);

  load(force = false): Promise<void> {
    if (force) this.pending = null;
    this.pending ??= this.api
      .projects()
      .then((list) => this.set(list))
      .catch(() => undefined);
    return this.pending;
  }

  /** The list of the start page came — the menu takes it instead of asking again. */
  set(list: ProjectListItem[]) {
    this.scope.remember(list);
    this._projects.set(list);
    this.pending = Promise.resolve();
  }

  starred(key: string, on: boolean) {
    this._projects.update((list) => list.map((p) => (p.key === key ? { ...p, starred: on } : p)));
  }
}
