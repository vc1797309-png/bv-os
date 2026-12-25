import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import type { Request } from "express";
import { eq, sql } from "drizzle-orm";
import { db, developerOsLoginAttemptsTable } from "@workspace/db";
import { DeveloperOsServiceError } from "./developer-os-errors";

const COOKIE_NAME = "bulov_developer_os";
const SESSION_HOURS = 8;
const LOGIN_WINDOW_MINUTES = 15;
const LOGIN_MAX_ATTEMPTS = 5;

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new DeveloperOsServiceError(
      "Для приватной сессии необходим SESSION_SECRET длиной не менее 32 символов.",
      503,
    );
  }
  return secret;
}

function sign(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

function readCookie(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const entry = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`));
  if (!entry) return null;
  try {
    return decodeURIComponent(entry.slice(COOKIE_NAME.length + 1));
  } catch {
    return null;
  }
}

export function developerOsSessionFromRequest(
  req: Request,
): { expiresAt: string } | null {
  let secret: string;
  try {
    secret = sessionSecret();
  } catch {
    return null;
  }
  const value = readCookie(req);
  if (!value) return null;
  const separator = value.lastIndexOf(".");
  if (separator <= 0) return null;
  const payload = value.slice(0, separator);
  const provided = Buffer.from(value.slice(separator + 1));
  const expected = Buffer.from(sign(payload, secret));
  if (
    provided.length !== expected.length ||
    !timingSafeEqual(provided, expected)
  ) {
    return null;
  }
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
      exp?: number;
    };
    if (!Number.isSafeInteger(claims.exp) || !claims.exp || claims.exp <= Date.now()) {
      return null;
    }
    return { expiresAt: new Date(claims.exp).toISOString() };
  } catch {
    return null;
  }
}

export function createDeveloperOsSession(): {
  cookieValue: string;
  expiresAt: string;
} {
  const exp = Date.now() + SESSION_HOURS * 60 * 60 * 1000;
  const encoded = Buffer.from(JSON.stringify({ exp })).toString("base64url");
  return {
    cookieValue: `${encoded}.${sign(encoded, sessionSecret())}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function developerOsCookieHeader(value: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=${encodeURIComponent(value)}; HttpOnly; SameSite=Strict; Path=/api/developer-os; Max-Age=${SESSION_HOURS * 60 * 60}${secure}`;
}

export function clearDeveloperOsCookieHeader(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/api/developer-os; Max-Age=0${secure}`;
}

function clientIpHash(req: Request, secret: string): string {
  return createHmac("sha256", secret)
    .update(req.ip || "unknown")
    .digest("hex");
}

async function loginLocked(ipHash: string): Promise<boolean> {
  const [row] = await db
    .select({ lockedUntil: developerOsLoginAttemptsTable.lockedUntil })
    .from(developerOsLoginAttemptsTable)
    .where(eq(developerOsLoginAttemptsTable.ipHash, ipHash))
    .limit(1);
  return Boolean(row?.lockedUntil && row.lockedUntil > new Date());
}

async function recordLoginFailure(ipHash: string): Promise<void> {
  await db
    .insert(developerOsLoginAttemptsTable)
    .values({ ipHash, attempts: 1, windowStartedAt: new Date() })
    .onConflictDoUpdate({
      target: developerOsLoginAttemptsTable.ipHash,
      set: {
        attempts: sql`CASE
          WHEN ${developerOsLoginAttemptsTable.windowStartedAt} < now() - interval '${sql.raw(String(LOGIN_WINDOW_MINUTES))} minutes'
          THEN 1 ELSE ${developerOsLoginAttemptsTable.attempts} + 1 END`,
        windowStartedAt: sql`CASE
          WHEN ${developerOsLoginAttemptsTable.windowStartedAt} < now() - interval '${sql.raw(String(LOGIN_WINDOW_MINUTES))} minutes'
          THEN now() ELSE ${developerOsLoginAttemptsTable.windowStartedAt} END`,
        lockedUntil: sql`CASE
          WHEN ${developerOsLoginAttemptsTable.windowStartedAt} < now() - interval '${sql.raw(String(LOGIN_WINDOW_MINUTES))} minutes'
          THEN NULL
          WHEN ${developerOsLoginAttemptsTable.attempts} + 1 >= ${LOGIN_MAX_ATTEMPTS}
          THEN now() + interval '${sql.raw(String(LOGIN_WINDOW_MINUTES))} minutes'
          ELSE ${developerOsLoginAttemptsTable.lockedUntil} END`,
      },
    });
}

export async function verifyDeveloperOsPassword(
  req: Request,
  password: string,
): Promise<void> {
  const configured = process.env.MASTER_PASSWORD;
  const secret = sessionSecret();
  if (!configured || Buffer.byteLength(configured) < 12) {
    throw new DeveloperOsServiceError(
      "Настройте MASTER_PASSWORD не короче 12 символов в секретах проекта.",
      503,
    );
  }
  const ipHash = clientIpHash(req, secret);
  if (await loginLocked(ipHash)) {
    throw new DeveloperOsServiceError(
      "Слишком много попыток входа. Подождите 15 минут.",
      429,
    );
  }
  const suppliedHash = createHash("sha256").update(password).digest();
  const configuredHash = createHash("sha256").update(configured).digest();
  if (!timingSafeEqual(suppliedHash, configuredHash)) {
    await recordLoginFailure(ipHash);
    throw new DeveloperOsServiceError("Неверный пароль.", 401);
  }
  await db
    .delete(developerOsLoginAttemptsTable)
    .where(eq(developerOsLoginAttemptsTable.ipHash, ipHash));
}

function encryptionSecret(): string {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new DeveloperOsServiceError(
      "Настройте ENCRYPTION_KEY длиной не менее 32 символов для зашифрованного хранилища.",
      503,
    );
  }
  return secret;
}

export function encryptVault(value: unknown): string {
  const secret = encryptionSecret();
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(secret, salt, 32);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    "v1",
    salt.toString("base64url"),
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptVault<T>(encoded: string): T {
  const secret = encryptionSecret();
  const [version, saltEncoded, ivEncoded, tagEncoded, ciphertextEncoded] =
    encoded.split(".");
  if (
    version !== "v1" ||
    !saltEncoded ||
    !ivEncoded ||
    !tagEncoded ||
    !ciphertextEncoded
  ) {
    throw new DeveloperOsServiceError(
      "Зашифрованные данные проекта имеют неверный формат.",
      500,
    );
  }
  try {
    const salt = Buffer.from(saltEncoded, "base64url");
    const iv = Buffer.from(ivEncoded, "base64url");
    const tag = Buffer.from(tagEncoded, "base64url");
    const ciphertext = Buffer.from(ciphertextEncoded, "base64url");
    const key = scryptSync(secret, salt, 32);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
    return JSON.parse(plaintext) as T;
  } catch {
    throw new DeveloperOsServiceError(
      "Не удалось расшифровать хранилище. Проверьте ENCRYPTION_KEY и не заменяйте его.",
      503,
    );
  }
}

export function hasDeveloperOsEncryptionKey(): boolean {
  return Boolean(
    process.env.ENCRYPTION_KEY &&
      Buffer.byteLength(process.env.ENCRYPTION_KEY) >= 32,
  );
}
