import { THIS_MODULE } from '../auth/auth.constants.js';

/** This module as the portal names it (the audience of the service tokens, platform/contracts/apps). */
export const INTEGRATION_MODULE = THIS_MODULE;

/** The metadata key: the scope a route of the portal requires. */
export const SERVICE_SCOPE = 'projects:serviceScope';

/** The companies of one request of the portal (its whole list fits; more — a sign of a mistake). */
export const MAX_OFFER_CODES = 1000;

/** ЄДРПОУ (8 digits) or РНОКПП of a sole proprietor (10). */
export const COMPANY_CODE = /^(\d{8}|\d{10})$/;

/** The media types of the files of a signed offer. */
export const TEXT_MIME = 'text/plain; charset=utf-8';
export const P7S_MIME = 'application/pkcs7-signature';
