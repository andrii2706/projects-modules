import { Injectable, signal } from '@angular/core';
import type { IssueCard, IssueCreateRequest } from '../interfaces/project.interface';

/**
 * The window «Створити задачу»: opened from the board (the button, a column, the key C) and lives in the frame of
 * the module; a page that shows the project hears of the created issue and puts the card in place.
 */
@Injectable({ providedIn: 'root' })
export class IssueCreateService {
  private readonly _request = signal<IssueCreateRequest | null>(null);
  private readonly _created = signal<{ projectKey: string; card: IssueCard; top: boolean } | null>(
    null,
  );

  readonly request = this._request.asReadonly();
  readonly created = this._created.asReadonly();
  /** A child issue was created from the page of its parent: that page reloads. */
  private readonly _child = signal<{ parentKey: string; key: string } | null>(null);
  readonly childCreated = this._child.asReadonly();

  open(request: Partial<IssueCreateRequest> = {}) {
    this._request.set({
      projectKey: request.projectKey ?? null,
      columnId: request.columnId ?? null,
      top: request.top,
      parentKey: request.parentKey ?? null,
      type: request.type,
    });
  }

  close() {
    this._request.set(null);
  }

  done(projectKey: string, card: IssueCard, top = false) {
    this._created.set({ projectKey, card, top });
    if (card.parentKey) this._child.set({ parentKey: card.parentKey, key: card.key });
  }
}
