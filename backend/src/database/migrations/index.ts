import { Init1795200000000 } from './1795200000000-Init.js';
import { AccessNotifications1795300000000 } from './1795300000000-AccessNotifications.js';
import { TimeTracking1795400000000 } from './1795400000000-TimeTracking.js';
import { ModuleAccess1795500000000 } from './1795500000000-ModuleAccess.js';
import { OwnAccounts1795600000000 } from './1795600000000-OwnAccounts.js';
import { Industry1795700000000 } from './1795700000000-Industry.js';
import { Billing1795800000000 } from './1795800000000-Billing.js';
import { BankSync1795900000000 } from './1795900000000-BankSync.js';
import { PublicOffer1796000000000 } from './1796000000000-PublicOffer.js';
import { AdminAccounts1796100000000 } from './1796100000000-AdminAccounts.js';

/** In order; a new change is a new migration at the end, never an edit of an old one. */
export const MIGRATIONS = [
  Init1795200000000,
  AccessNotifications1795300000000,
  TimeTracking1795400000000,
  ModuleAccess1795500000000,
  OwnAccounts1795600000000,
  Industry1795700000000,
  Billing1795800000000,
  BankSync1795900000000,
  PublicOffer1796000000000,
  AdminAccounts1796100000000,
];
