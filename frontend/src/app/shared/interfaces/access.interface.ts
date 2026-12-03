/** The roles of a company in this module (the main administrator is not one of them). */
export type CompanyRole = 'ENTITY_ADMIN' | 'DIRECTOR' | 'HR';

/** A support access of the main administrator from the portal: why, and until when (seconds). */
export interface SupportGrant {
  reason: string;
  until: number;
}

/** GET api/access — the people of the company in this module. */
export interface AccessView {
  accounts: AccessAccount[];
  invitations: AccessInvitation[];
  /** The support accesses of the main administrator to this company: when and why. */
  support: SupportVisit[];
}

export interface AccessAccount {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  lastSeenAt: string | null;
  /** The account of the one who looks — he does not change himself. */
  self: boolean;
}

export interface AccessInvitation {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
}

export interface SupportVisit {
  at: string;
  reason: string;
}

/** What is typed in the form «Запросити». */
export interface InviteForm {
  email: string;
  role: CompanyRole;
}
