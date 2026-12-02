/** AES-256-GCM for the LINE session at rest. The stored name is authenticated, so values cannot be swapped. */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const IV = 12;
const TAG = 16;

/** LINE_SESSION_KEY (64 hex characters) as bytes; null when unset or malformed. */
export const sessionKey = (hex: string | undefined): Buffer | null => (/^[0-9a-fA-F]{64}$/.test(hex ?? "") ? Buffer.from(hex!, "hex") : null);

export function seal(key: Buffer, name: string, plain: string): string {
  const iv = randomBytes(IV);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(name));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function open(key: Buffer, name: string, sealed: string): string {
  const bytes = Buffer.from(sealed, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, IV), { authTagLength: TAG })
    .setAAD(Buffer.from(name))
    .setAuthTag(bytes.subarray(IV, IV + TAG));
  return Buffer.concat([decipher.update(bytes.subarray(IV + TAG)), decipher.final()]).toString("utf8");
}
