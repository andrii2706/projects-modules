import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  BankLinkForm,
  BankRunView,
  BankStatusView,
  BankTxView,
  BillingSettingsView,
  BillingView,
  InvoiceView,
  OfferDocument,
  OfferHeadForm,
  OfferStatus,
  PlanCode,
  TermsDocument,
  VendorCompanyRow,
  VendorInvoiceForm,
} from '../interfaces/billing.interface';

/** «Оплата» of the company, «Оплати модуля» of the main administrator and the public offer. */
@Injectable({ providedIn: 'root' })
export class BillingApiService {
  private readonly http = inject(HttpClient);

  view(): Promise<BillingView> {
    return firstValueFrom(this.http.get<BillingView>('api/billing'));
  }

  choose(plan: PlanCode, note = ''): Promise<BillingView> {
    return firstValueFrom(
      this.http.post<BillingView>('api/billing/plan', {
        plan,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    );
  }

  /** The invoice by mail with its PDF: to an address (the accountant) or, empty, to the heads of the company. */
  send(
    id: string,
    email: string,
    vendor = false,
  ): Promise<{ sentTo: number; invoice: InvoiceView }> {
    const base = vendor ? 'api/billing/vendor/invoices' : 'api/billing/invoices';
    return firstValueFrom(
      this.http.post<{ sentTo: number; invoice: InvoiceView }>(
        `${base}/${id}/send`,
        email.trim() ? { email: email.trim() } : {},
      ),
    );
  }

  bank(): Promise<BankStatusView> {
    return firstValueFrom(this.http.get<BankStatusView>('api/billing/vendor/bank'));
  }

  syncNow(): Promise<BankRunView> {
    return firstValueFrom(this.http.post<BankRunView>('api/billing/vendor/bank/sync', {}));
  }

  upload(file: File): Promise<BankRunView> {
    const body = new FormData();
    body.append('file', file, file.name);
    return firstValueFrom(this.http.post<BankRunView>('api/billing/vendor/bank/statement', body));
  }

  link(txId: string, form: BankLinkForm): Promise<BankTxView> {
    return firstValueFrom(
      this.http.post<BankTxView>(`api/billing/vendor/bank/transactions/${txId}/link`, form),
    );
  }

  ignore(txId: string, note: string): Promise<BankTxView> {
    return firstValueFrom(
      this.http.post<BankTxView>(`api/billing/vendor/bank/transactions/${txId}/ignore`, { note }),
    );
  }

  renew(): Promise<InvoiceView> {
    return firstValueFrom(this.http.post<InvoiceView>('api/billing/renew', {}));
  }

  /** The PDF goes with the cookie of the session (same origin) — a plain link downloads it. */
  pdfUrl(id: string): string {
    return `api/billing/invoices/${id}/pdf`;
  }

  companies(): Promise<VendorCompanyRow[]> {
    return firstValueFrom(this.http.get<VendorCompanyRow[]>('api/billing/vendor/companies'));
  }

  setRequired(id: string, required: boolean): Promise<VendorCompanyRow> {
    return firstValueFrom(
      this.http.put<VendorCompanyRow>(`api/billing/vendor/companies/${id}/required`, { required }),
    );
  }

  extendTrial(id: string, until: string): Promise<VendorCompanyRow> {
    return firstValueFrom(
      this.http.post<VendorCompanyRow>(`api/billing/vendor/companies/${id}/trial`, { until }),
    );
  }

  issue(id: string, form: VendorInvoiceForm): Promise<InvoiceView> {
    return firstValueFrom(
      this.http.post<InvoiceView>(`api/billing/vendor/companies/${id}/invoices`, {
        months: form.months,
        total: form.total,
        ...(form.description.trim() ? { description: form.description.trim() } : {}),
      }),
    );
  }

  invoices(companyId?: string): Promise<InvoiceView[]> {
    const q = companyId ? `?company=${companyId}` : '';
    return firstValueFrom(this.http.get<InvoiceView[]>(`api/billing/vendor/invoices${q}`));
  }

  markPaid(id: string, paidAt: string): Promise<InvoiceView> {
    return firstValueFrom(
      this.http.post<InvoiceView>(`api/billing/vendor/invoices/${id}/paid`, { paidAt }),
    );
  }

  cancel(id: string): Promise<InvoiceView> {
    return firstValueFrom(
      this.http.post<InvoiceView>(`api/billing/vendor/invoices/${id}/cancel`, {}),
    );
  }

  settings(): Promise<BillingSettingsView> {
    return firstValueFrom(this.http.get<BillingSettingsView>('api/billing/vendor/settings'));
  }

  saveSettings(form: Omit<BillingSettingsView, 'ready'>): Promise<BillingSettingsView> {
    return firstValueFrom(this.http.put<BillingSettingsView>('api/billing/vendor/settings', form));
  }

  // ── the public offer ───────────────────────────────────────────────────────────────────────────────────────────
  /** The text of the offer in force (public — the sign-up page links to it too). */
  terms(): Promise<TermsDocument> {
    return firstValueFrom(this.http.get<TermsDocument>('api/terms'));
  }

  offerStatus(): Promise<OfferStatus> {
    return firstValueFrom(this.http.get<OfferStatus>('api/terms/status'));
  }

  /** A new statement of acceptance naming the head — the exact bytes he signs. */
  offerDocument(head: OfferHeadForm): Promise<OfferDocument> {
    return firstValueFrom(
      this.http.post<OfferDocument>('api/terms/document', {
        headName: head.name.trim(),
        headPosition: head.position.trim(),
        ...(head.address.trim() ? { address: head.address.trim() } : {}),
      }),
    );
  }

  /** The head's detached signature (.p7s, base64) of the statement. */
  signOffer(id: string, signature: string): Promise<OfferStatus> {
    return firstValueFrom(
      this.http.post<OfferStatus>(`api/terms/document/${encodeURIComponent(id)}/sign`, {
        signature,
      }),
    );
  }
}
