/** Minimal description of the EndUser API from eusign.js (the IIT signing widget) that we use. */
export interface EndUserCertificate {
  infoEx?: { publicKeyType?: number; keyUsageType?: number };
}

export interface EndUserInstance {
  ReadPrivateKey(): Promise<EndUserCertificate[]>;
  SignData(
    data: Uint8Array,
    external: boolean,
    asBase64String: boolean,
    signAlgo?: number,
    previousSign?: string | null,
    signType?: number,
  ): Promise<string>;
  ResetPrivateKey?(): Promise<void>;
  destroy?(): void;
}

export interface EndUserConstructor {
  new (
    parentId: string,
    id: string,
    src: string,
    formType: number,
    formParams?: unknown,
  ): EndUserInstance;
  FormType?: Record<string, number>;
  SignAlgo?: Record<string, number>;
  SignType?: Record<string, number>;
}

/** widget — the key right on the page (IIT); upload — a .p7s made by any KEP program. */
export type SigningMode = 'widget' | 'upload';

/** `window` with the IIT library loaded (eusign.js defines a global EndUser). */
export interface WindowWithEndUser {
  EndUser?: EndUserConstructor;
}
