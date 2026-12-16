import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { requiredEnv } from "./config.ts";
import { ApiError } from "./http.ts";

function encryptionKey(): Buffer {
  const value = requiredEnv("INTEGRATION_ENCRYPTION_KEY");
  const key = Buffer.from(value, "base64");
  if (key.length !== 32 || key.toString("base64") !== value) {
    throw new ApiError(
      503,
      "setup_required",
      "The connection encryption key is not configured correctly.",
    );
  }
  return key;
}

// The context is authenticated too: ciphertext cannot be moved between users,
// providers, or the short-lived OAuth state cookie and token store.
export function encrypt(value: unknown, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(context));
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decrypt(value: string, context: string): unknown {
  const [version, encodedIv, encodedTag, encodedData, extra] = value.split(".");
  if (version !== "v1" || !encodedIv || !encodedTag || !encodedData || extra)
    throw new Error("Invalid encrypted value");
  const iv = Buffer.from(encodedIv, "base64url");
  const tag = Buffer.from(encodedTag, "base64url");
  if (iv.length !== 12 || tag.length !== 16)
    throw new Error("Invalid encrypted value");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(tag);
  const raw = Buffer.concat([
    decipher.update(Buffer.from(encodedData, "base64url")),
    decipher.final(),
  ]);
  return JSON.parse(raw.toString("utf8"));
}
