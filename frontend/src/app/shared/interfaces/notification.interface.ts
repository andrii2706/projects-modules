/** The answers of the API — the same shapes as backend/src/shared/interfaces/notification.interface.ts. */

/** What a person may get letters about (the settings «Про що писати»). */
export type NotifyEvent =
  'assigned' | 'comment' | 'status' | 'due' | 'estimate' | 'details' | 'created';
/** How often the letters about the changes come. */
export type NotifyCadence = 'instant' | 'hourly' | 'daily';
/** The summary of the projects a person leads. */
export type DigestCadence = 'weekly' | 'daily' | 'off';

/** GET/PUT api/notifications/settings */
export interface NotificationSettingsView {
  events: Record<NotifyEvent, boolean>;
  cadence: NotifyCadence;
  quietNights: boolean;
  digest: DigestCadence;
  /** All the letters are off («Вимкнути всі листи», «Відписатися»). */
  muted: boolean;
  /** Where the letters go: the address of the account of the portal. */
  email: string;
  /** How many open projects the person leads — the summary is for them (a manager: every project). */
  leads: number;
  isManager: boolean;
  /** Letters are sent at all (SMTP is set; locally — into files). */
  mailOn: boolean;
}

/** A change waiting in the queue of a person (the issue is the row of the queue). */
export interface QueuedChange {
  kind: string;
  field: string | null;
  from: string | null;
  to: string | null;
  actorId: string | null;
  at: string;
}

/** POST api/notifications/unsubscribe — what a link of a letter turned off. */
export interface UnsubscribeResult {
  done: 'all' | 'issue' | 'digest';
  issueKey?: string;
}

/** PUT api/notifications/settings — only what changes. */
export type NotificationSettingsChanges = Partial<
  Pick<NotificationSettingsView, 'cadence' | 'quietNights' | 'digest' | 'muted'>
> & { events?: Partial<Record<NotifyEvent, boolean>> };
