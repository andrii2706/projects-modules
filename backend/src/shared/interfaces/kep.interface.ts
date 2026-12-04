/** The owner of a qualified e-signature as the certificate states him. */
export interface KepSigner {
  /** «ПЕТРЕНКО ІВАН ІВАНОВИЧ» / «Петренко Іван Іванович» — as in the certificate. */
  fullName: string;
  /** EDRPOU of the organization in the certificate (keys of an employee); '' — a personal key. */
  edrpou: string;
  /** RNOKPP of the owner — masked only («••••••1234»). */
  drfoMasked: string;
  /** Who issued the certificate (the qualified provider). */
  issuer: string;
  serial: string;
  /** Signing time from the timestamp / the signature; null — not stated. */
  signedAt: Date | null;
}

/**
 * QUALIFIED — checked with jkurwa: the signature, the chain to a qualified provider (ЦЗО), the status (OCSP);
 * BASIC — only the structure, the hash and ECDSA/RSA (no chain) — development only.
 */
export type KepLevel = 'QUALIFIED' | 'BASIC';

export interface KepCheck {
  signer: KepSigner;
  level: KepLevel;
  /** The signature as DER — stored unchanged as the proof. */
  der: Buffer;
}

// ── a signature file (CMS / CAdES, .p7s) as kep/utils/cms.utils reads it ──────────────────────────────────────────
export type SignatureVerification =
  /** The document matches, the signature is cryptographically valid (ECDSA/RSA). */
  | 'VALID'
  /** The document matches the signed one (hash); the DSTU 4145 signature itself is checked by jkurwa / czo.gov.ua. */
  | 'DIGEST_MATCH'
  /** An unknown algorithm — the server confirms nothing. */
  | 'UNVERIFIED';

export interface SignerCertificate {
  commonName: string;
  surname: string;
  givenName: string;
  title: string;
  organization: string;
  organizationUnit: string;
  /** EDRPOU of the organization (from organizationIdentifier or SubjectDirectoryAttributes). */
  edrpou: string;
  /** RNOKPP of the key owner — masked only, never stored in full. */
  drfoMasked: string;
  locality: string;
  issuer: string;
  serialNumber: string;
  validFrom: Date;
  validTo: Date;
  keyAlgorithm: string;
}

export interface ParsedSigner {
  digestAlgorithm: string;
  signatureAlgorithm: string;
  signingTime: Date | null;
  hasTimestamp: boolean;
  certificate: SignerCertificate | null;
  verification: SignatureVerification;
  /** Explanations for the user when something is wrong or the check is partial. */
  notes: string[];
}

export interface ParsedSignatureFile {
  /** DER bytes of the signature (normalized even if base64/PEM was uploaded). */
  der: Buffer;
  detached: boolean;
  signers: ParsedSigner[];
}

/** An ASN.1 value with a string inside (pkijs/asn1js objects are untyped here). */
export interface Asn1ValueBlock {
  valueBlock?: { value?: unknown };
}
