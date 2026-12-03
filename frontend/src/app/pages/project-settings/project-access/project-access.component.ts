import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { MEMBER_ROLE_ITEMS, ROLE_MATRIX } from '../../../shared/constants/access.constants';
import type {
  MemberRole,
  ProjectMemberView,
  ProjectView,
} from '../../../shared/interfaces/project.interface';
import { ProjectsApiService } from '../../../shared/services/projects-api.service';
import { apiMessage, plural } from '../../../shared/utils/projects.utils';
import { loaded } from '../../../shared/utils/resource.utils';
import {
  UiAvatarComponent,
  UiButtonComponent,
  UiConfirmService,
  UiIconButtonComponent,
  UiModalComponent,
  UiSelectComponent,
  UiSkeletonListComponent,
  UiToastService,
} from '@mr/ui';

/**
 * «Доступ» of a project (for its lead): the members of the project with their roles, and the window «Додати людей». The access to the module itself is given in the portal.
 */
@Component({
  selector: 'app-project-access',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiSkeletonListComponent,
    UiAvatarComponent,
    UiModalComponent,
    UiSelectComponent,
    UiButtonComponent,
    UiIconButtonComponent,
  ],
  templateUrl: './project-access.component.html',
})
export class ProjectAccessComponent {
  private readonly api = inject(ProjectsApiService);
  private readonly toasts = inject(UiToastService);
  private readonly dialogs = inject(UiConfirmService);

  readonly project = input.required<ProjectView>();

  protected readonly roleItems = MEMBER_ROLE_ITEMS;
  protected readonly matrix = ROLE_MATRIX;
  protected readonly members = resource({
    params: () => ({ key: this.project().key }),
    loader: ({ params }) => this.api.members(params.key),
  });
  protected readonly view = computed(() => loaded(this.members) ?? null);
  protected readonly busy = signal(false);

  // the window «Додати людей»
  protected readonly adding = signal(false);
  protected readonly query = signal('');
  protected readonly picked = signal<ReadonlySet<string>>(new Set());
  protected readonly addRole = signal<MemberRole>('member');
  protected readonly found = computed(() => {
    const q = this.query().trim().toLowerCase();
    const all = this.view()?.candidates ?? [];
    return q ? all.filter((c) => `${c.fullName} ${c.email}`.toLowerCase().includes(q)) : all;
  });
  protected readonly addLabel = computed(() => {
    const n = this.picked().size;
    return n ? `Додати ${plural(n, ['людину', 'людини', 'людей'])}` : 'Додати';
  });

  protected openAdd() {
    this.query.set('');
    this.picked.set(new Set());
    this.addRole.set('member');
    this.adding.set(true);
  }

  protected toggle(id: string) {
    this.picked.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  private async call(work: () => Promise<unknown>, done?: string): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    try {
      const view = await work();
      if (view && typeof view === 'object' && 'members' in view) {
        this.members.set(view as NonNullable<ReturnType<typeof this.view>>);
      }
      if (done) this.toasts.success(done);
      return true;
    } catch (err) {
      this.toasts.error(apiMessage(err, 'Не вдалося змінити доступ'));
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  protected async add() {
    const ids = [...this.picked()];
    if (!ids.length) return;
    const ok = await this.call(
      () => this.api.addMembers(this.project().key, ids, this.addRole()),
      `${plural(ids.length, ['людину', 'людини', 'людей'])} додано — їм прийде лист`,
    );
    if (ok) this.adding.set(false);
  }

  protected setRole(m: ProjectMemberView, role: string) {
    if (role === m.role) return;
    void this.call(
      () => this.api.updateMember(this.project().key, m.id, role as MemberRole),
      `${m.fullName}: ${role === 'viewer' ? 'спостерігач' : 'учасник'}`,
    );
  }

  protected async remove(m: ProjectMemberView) {
    const ok = await this.dialogs.confirm({
      title: `Прибрати ${m.fullName} з проєкту?`,
      text: 'Задачі лишаться за нею чи ним, але проєкт зникне з їхнього списку і листи про нього більше не прийдуть.',
      confirmLabel: 'Прибрати',
      tone: 'danger',
    });
    if (ok) {
      void this.call(
        () => this.api.removeMember(this.project().key, m.id),
        `${m.fullName} більше не в проєкті`,
      );
    }
  }
}
