import { computed, inject, Injectable } from '@angular/core';
import { vocabularyOf } from '../constants/industry.constants';
import { SessionService } from './session.service';

/** The words of the module for the company of the session (IT, an audit firm, a law firm, any business). */
@Injectable({ providedIn: 'root' })
export class VocabularyService {
  private readonly session = inject(SessionService);
  readonly words = computed(() => vocabularyOf(this.session.user()?.industry));
  readonly chosen = computed(() => !!this.session.user()?.industryChosen);
}
