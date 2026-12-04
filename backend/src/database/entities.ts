import { AuditLog } from '../audit/audit-log.entity.js';
import { BankSyncRun } from '../billing/entities/bank-sync-run.entity.js';
import { BankTransaction } from '../billing/entities/bank-transaction.entity.js';
import { BillingInvoice } from '../billing/entities/billing-invoice.entity.js';
import { BillingSettings } from '../billing/entities/billing-settings.entity.js';
import { BillingSubscription } from '../billing/entities/billing-subscription.entity.js';
import { OfferSignature } from '../billing/entities/offer-signature.entity.js';
import { AccessInvitation } from '../auth/entities/access-invitation.entity.js';
import { Account } from '../auth/entities/account.entity.js';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { PasswordReset } from '../auth/entities/password-reset.entity.js';
import { SignupRequest } from '../auth/entities/signup-request.entity.js';
import { UsedTicket } from '../auth/entities/used-ticket.entity.js';
import { ChecklistItem } from '../issues/entities/checklist-item.entity.js';
import { IssueComment } from '../issues/entities/issue-comment.entity.js';
import { IssueEvent } from '../issues/entities/issue-event.entity.js';
import { Issue } from '../issues/entities/issue.entity.js';
import { IssueWorklog } from '../issues/entities/issue-worklog.entity.js';
import { BoardColumn } from '../projects/entities/board-column.entity.js';
import { ProjectStar } from '../projects/entities/project-star.entity.js';
import { Project } from '../projects/entities/project.entity.js';

export const ENTITIES = [
  LegalEntity,
  Account,
  Project,
  ProjectStar,
  BoardColumn,
  Issue,
  IssueComment,
  ChecklistItem,
  IssueEvent,
  IssueWorklog,
  AuditLog,
  AccessInvitation,
  UsedTicket,
  SignupRequest,
  PasswordReset,
  BillingSubscription,
  BillingInvoice,
  BillingSettings,
  BankTransaction,
  BankSyncRun,
  OfferSignature,
];
