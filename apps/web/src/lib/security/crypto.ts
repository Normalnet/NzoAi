import crypto from "node:crypto";

const DEV_FALLBACK_SECRET = "a_very_secret_key_minimum_32_characters_long_12345";
const ENC_PREFIX = "enc:v1:";

export function getMasterSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (secret && secret.trim().length >= 16) {
    return secret.trim();
  }
  if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
    console.warn(
      "[security] WARNING: BETTER_AUTH_SECRET is missing or too short in production. Set a 32+ char secret immediately."
    );
  }
  return secret || DEV_FALLBACK_SECRET;
}

function deriveKey(purpose: string): Buffer {
  const master = process.env.ENCRYPTION_KEY || getMasterSecret();
  return Buffer.from(
    crypto.hkdfSync("sha256", Buffer.from(master, "utf8"), Buffer.from("nzoai-salt-v1", "utf8"), Buffer.from(purpose, "utf8"), 32)
  );
}

/**
 * Encrypts a sensitive string (such as a custom AI model API key) with AES-256-GCM.
 */
export function encryptSecret(plaintext: string): string {
  if (!plaintext) return "";
  if (plaintext.startsWith(ENC_PREFIX)) return plaintext;

  const key = deriveKey("model-api-key-encryption");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

/**
 * Decrypts an AES-256-GCM encrypted secret, or transparently returns legacy plaintext rows
 * so existing production rows continue working without a destructive migration.
 */
export function decryptSecret(stored: string | null | undefined): string | undefined {
  if (!stored) return undefined;
  if (!stored.startsWith(ENC_PREFIX)) {
    return stored;
  }

  try {
    const payload = stored.slice(ENC_PREFIX.length);
    const [ivB64, tagB64, dataB64] = payload.split(":");
    if (!ivB64 || !tagB64 || !dataB64) return undefined;

    const key = deriveKey("model-api-key-encryption");
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    const encrypted = Buffer.from(dataB64, "base64url");

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString("utf8");
  } catch (err) {
    console.error("[security] Failed to decrypt stored secret:", err);
    return undefined;
  }
}

export const MASKED_SECRET_SENTINEL = "••••••••";

/**
 * Timing-safe string HMAC comparison.
 */
export function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  try {
    const a = Buffer.from(aHex, "utf8");
    const b = Buffer.from(bHex, "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Signs a short-lived JSON token (for realtime rooms, webhook callbacks, or impersonation return).
 */
export function signHmacToken<T extends Record<string, any>>(payload: T, purpose = "signed-token"): string {
  const key = deriveKey(purpose);
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", key).update(encodedPayload).digest("base64url");
  return `${encodedPayload}.${sig}`;
}

/**
 * Verifies a token produced by signHmacToken and checks optional `exp` (epoch ms).
 */
export function verifyHmacToken<T extends Record<string, any>>(token: string, purpose = "signed-token"): T | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;

  const encodedPayload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  const key = deriveKey(purpose);
  const expectedSig = crypto.createHmac("sha256", key).update(encodedPayload).digest("base64url");

  if (!timingSafeHexEqual(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as T;
    if (typeof (parsed as any).exp === "number" && Date.now() > (parsed as any).exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Signs a single parameter (e.g. Firecrawl webhook chatbotId) with HMAC-SHA256.
 */
export function signWebhookParam(value: string, purpose = "webhook-param"): string {
  const key = deriveKey(purpose);
  return crypto.createHmac("sha256", key).update(value).digest("hex");
}

export function verifyWebhookParam(value: string, signature: string | null | undefined, purpose = "webhook-param"): boolean {
  if (!value || !signature) return false;
  const expected = signWebhookParam(value, purpose);
  return timingSafeHexEqual(expected, signature);
}

/**
 * Escapes untrusted strings before interpolation into HTML email templates.
 */
export function escapeHtml(input: unknown): string {
  const str = String(input ?? "");
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
