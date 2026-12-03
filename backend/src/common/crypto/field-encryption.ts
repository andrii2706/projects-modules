/**
 * Field-level encryption in the DB (AES-256-GCM) — protection in case a dump/backup leaks.
 * Format: enc:v1:<iv>:<tag>:<ciphertext> (base64url). Legacy plain values are read as is.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { ValueTransformer } from 'typeorm';
import { loadEnv } from '../../config/env.js';

const PREFIX = 'enc:v1:';

function keys() {
  return { data: loadEnv().dataKey };
}

export function isEncrypted(value: string | null | undefined): boolean {
  return !!value && value.startsWith(PREFIX);
}

export function encryptField(plain: string | null | undefined): string | null | undefined {
  if (plain === null || plain === undefined || plain === '' || isEncrypted(plain)) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keys().data, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function decryptField(stored: string | null | undefined): string | null | undefined {
  if (!stored || !isEncrypted(stored)) return stored;
  const [iv, tag, data] = stored.slice(PREFIX.length).split(':');
  const decipher = createDecipheriv('aes-256-gcm', keys().data, Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}

export const encrypted: ValueTransformer = {
  to: (value: string | null | undefined) => encryptField(value),
  from: (value: string | null | undefined) => decryptField(value),
};
