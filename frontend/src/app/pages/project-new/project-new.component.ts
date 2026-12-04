import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PALETTE } from '../../shared/constants/projects.constants';
import { ProjectsApiService } from '../../shared/services/projects-api.service';
import { VocabularyService } from '../../shared/services/vocabulary.service';
import { WorkspaceService } from '../../shared/services/workspace.service';
import { apiMessage, fieldErrorsOf, suggestKey } from '../../shared/utils/projects.utils';
import {
  UiButtonComponent,
  UiButtonLinkDirective,
  UiSelectComponent,
  UiToastService,
} from '@mr/ui';
import { CompanyScopeService } from '../../shared/services/company-scope.service';

/**
 * «Створити проєкт»: the name, the key of its issues (offered from the name), the template, the colour. What a
 * project is, the examples and the templates — in the words of the company (an audit firm: a project is a client).
 */
@Component({
  selector: 'app-project-new',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, UiButtonComponent, UiButtonLinkDirective, UiSelectComponent],
  templateUrl: './project-new.component.html',
})
export class ProjectNewComponent {
  private readonly toast = inject(UiToastService);
  private readonly api = inject(ProjectsApiService);
  private readonly router = inject(Router);
  private readonly workspace = inject(WorkspaceService);
  /** The main administrator has no company: he says whose project it is (the one chosen on the pages first). */
  protected readonly scope = inject(CompanyScopeService);
  protected readonly company = linkedSignal(() => this.scope.selected() ?? '');

  /** ?template=support — from «Створити з шаблону». */
  readonly template = input<string>();

  private readonly vocabulary = inject(VocabularyService);
  protected readonly words = this.vocabulary.words;
  protected readonly templates = computed(() => this.words().templates);
  protected readonly palette = PALETTE;
  protected readonly typeLabels = computed(() => this.words().projectTypes);

  protected readonly name = signal('');
  /** Follows the name until the user types a key of his own. */
  protected readonly keyTouched = signal(false);
  protected readonly key = signal('');
  protected readonly chosen = linkedSignal(() =>
    this.templates().some((t) => t.id === this.template())
      ? this.template()!
      : (this.templates()[0]?.id ?? 'list'),
  );
  /** Who sees the new project: by default its members only (the data of the issues is personal). */
  protected readonly color = linkedSignal(
    () => this.templates().find((t) => t.id === this.chosen())?.color ?? PALETTE[0]!,
  );
  protected readonly description = signal('');
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly error = signal('');
  protected readonly saving = signal(false);

  constructor() {
    void this.scope.load();
  }

  protected typeName(value: string) {
    this.name.set(value);
    if (!this.keyTouched()) this.key.set(suggestKey(value));
  }

  protected typeKey(value: string) {
    this.keyTouched.set(true);
    this.key.set(value.toUpperCase().replace(/\s+/g, ''));
  }

  protected async save(event: Event) {
    event.preventDefault();
    if (this.saving()) return;
    if (this.scope.active() && !this.company()) {
      this.errors.set({ company: 'Оберіть компанію, якій належить проєкт' });
      return;
    }
    this.saving.set(true);
    this.errors.set({});
    this.error.set('');
    try {
      const companyId = this.scope.active() ? this.company() : null;
      const project = await this.api.createProject(
        {
          name: this.name().trim(),
          key: this.key().trim(),
          template: this.chosen(),
          description: this.description().trim(),
          color: this.color(),
        },
        companyId,
      );
      // the board of the new project opens in its company
      if (companyId) this.scope.select(companyId);
      await this.workspace.load(true);
      this.toast.success(`Проєкт «${project.name}» створено`);
      await this.router.navigate(['/p', project.key]);
    } catch (err) {
      this.errors.set(fieldErrorsOf(err));
      this.error.set(apiMessage(err));
    } finally {
      this.saving.set(false);
    }
  }
}
