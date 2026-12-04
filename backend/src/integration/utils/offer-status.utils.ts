import { BadRequestException } from '@nestjs/common';
import type { ModuleOfferStatus } from '../../platform/contracts/session.js';
import type { KepLevel } from '../../shared/interfaces/kep.interface.js';
import { COMPANY_CODE, MAX_OFFER_CODES } from '../integration.constants.js';

/** What of a signed offer the status is built from. */
export interface SignedOfferRow {
  termsVersion: string;
  signedAt: Date | null;
  signerName: string;
  kepLevel: KepLevel | null;
  /** The signature (CMS) is kept with the statement. */
  hasSignature: boolean;
}

/** «12345678,87654321» → the distinct codes; a wrong one or too many — 400 (nothing is looked up). */
export function parseCodes(raw: string | undefined): string[] {
  const codes = [
    ...new Set(
      (raw ?? '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
    ),
  ];
  if (codes.length > MAX_OFFER_CODES) throw new BadRequestException(`Не більше ${MAX_OFFER_CODES} кодів за раз`);
  const wrong = codes.find((c) => !COMPANY_CODE.test(c));
  if (wrong !== undefined) throw new BadRequestException('Код — 8 цифр ЄДРПОУ або 10 цифр РНОКПП');
  return codes;
}

/**
 * The offer of one company for the portal: the last signed edition (null — never signed), whether it is the one
 * in force, who signed it and with which KEP. Only the name of the signer — no РНОКПП, no certificate details.
 */
export function offerStatus(
  code: string,
  known: boolean,
  last: SignedOfferRow | null,
  currentVersion: string,
): ModuleOfferStatus {
  return {
    code,
    known,
    version: last?.termsVersion ?? null,
    signed: !!last && last.termsVersion === currentVersion,
    signedAt: last?.signedAt?.toISOString() ?? null,
    signerName: last?.signerName ?? '',
    kepLevel: last?.kepLevel ?? null,
    hasFiles: !!last?.hasSignature,
  };
}
