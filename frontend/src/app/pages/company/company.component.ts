import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import {
  delayedBusy,
  UiAlertComponent,
  UiButtonComponent,
  UiPageLoaderComponent,
  UiToastService,
} from '@mr/ui';
import {
  INDUSTRIES,
  isIndustry,
  VOCABULARY,
  vocabularyOf,
} from '../../shared/constants/industry.constants';
import type { Industry, IndustryChoice } from '../../shared/interfaces/industry.interface';
import { ProjectsApiService } from '../../shared/services/projects-api.service';
import { SessionService } from '../../shared/services/session.service';
import { canManageAccess } from '../../shared/utils/access.utils';
import { apiMessage } from '../../shared/utils/projects.utils';
import { CompanyPickerComponent } from '../../shared/components/company-picker/company-picker.component';
import { CompanyScopeService } from '../../shared/services/company-scope.service';

/**
 * «Компанія»: how the company works with projects. The words of the whole module follow it — IT keeps Scrum and
 * epics; an audit firm works with clients, works, procedures and remarks; a law firm — with cases and risks. Only
 * the names and the templates change, never the data. Only a head of the company changes it.
 */
@Component({
  selector: 'app-company',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CompanyPickerComponent, UiAlertComponent, UiPageLoaderComponent, UiButtonComponent],
  templateUrl: './company.component.html',
})
export class CompanyComponent {
  /** The main administrator has no company: this page of one company waits for his choice (never a 409). */
  protected readonly scope = inject(CompanyScopeService);
  private readonly api = inject(ProjectsApiService);
  private readonly session = inject(SessionService);
  private readonly toast = inject(UiToastService);

  protected readonly company = resource({
    params: () => this.scope.params(),
    loader: () => this.api.company(),
  });
  protected readonly loading = delayedBusy(
    computed(() => this.company.isLoading() && !this.company.hasValue()),
  );
  protected readonly canEdit = computed(() => canManageAccess(this.session.user()));
  protected readonly choices: IndustryChoice[] = INDUSTRIES.map((id) => ({
    id,
    words: VOCABULARY[id],
  }));

  /** The choice on the page (saved — what the company has). */
  protected readonly chosen = linkedSignal<Industry>(() => {
    const v = this.company.hasValue() ? this.company.value().industry : null;
    return isIndustry(v) ? v : 'general';
  });
  protected readonly words = computed(() => vocabularyOf(this.chosen()));
  protected readonly changed = computed(
    () =>
      this.company.hasValue() &&
      (this.chosen() !== this.company.value().industry || !this.company.value().industryChosen),
  );
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  /** «Робота · Ділянка · Задача · Зауваження» — the cards of an industry in a line. */
  protected wordsLine(id: Industry): string {
    const t = VOCABULARY[id].types;
    return [t.epic, t.story, t.task, t.bug].join(' · ');
  }

  protected async save() {
    if (!this.canEdit() || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      const saved = await this.api.setIndustry(this.chosen());
      this.company.set(saved);
      // the words of the module follow the company of the session (the main administrator has none)
      if (!this.scope.active()) this.session.setIndustry(saved.industry);
      this.toast.success(`Збережено: ${VOCABULARY[this.chosen()].title}. Назви модуля оновлено.`);
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося зберегти'));
    } finally {
      this.saving.set(false);
    }
  }
}
