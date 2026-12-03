import { computed, inject, Injectable, signal } from '@angular/core';
import type { BillingView } from '../interfaces/billing.interface';
import { billingNotice } from '../utils/billing.utils';
import { BillingApiService } from './billing-api.service';

/**
 * Where the payment of the company stands — one answer for the frame (the menu item «Оплата», the line above the
 * pages) and the page itself; loaded with the frame, refreshed after a payment action.
 */
@Injectable({ providedIn: 'root' })
export class BillingStateService {
  private readonly api = inject(BillingApiService);
  private readonly _view = signal<BillingView | null>(null);

  readonly view = this._view.asReadonly();
  /** The company pays this module itself — the menu shows «Оплата». */
  readonly required = computed(() => !!this._view()?.required);
  readonly notice = computed(() => billingNotice(this._view()));

  async load(): Promise<BillingView | null> {
    try {
      const view = await this.api.view();
      this._view.set(view);
      return view;
    } catch {
      return this._view();
    }
  }

  set(view: BillingView) {
    this._view.set(view);
  }
}
