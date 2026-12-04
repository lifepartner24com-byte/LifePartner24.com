import { z } from "zod";

const hexKey64Schema = z
  .string()
  .regex(/^[0-9a-fA-F]{64}$/, "Expected 64-character hex secret (32 bytes)");

const fieldKeysSchema = z
  .string()
  .min(1)
  .refine((val) => {
    const entries = val.split(",").map((s) => s.trim()).filter(Boolean);
    if (entries.length === 0) return false;
    return entries.every((entry) => {
      const [idStr, hex] = entry.split(":");
      const id = Number(idStr);
      return Number.isInteger(id) && id >= 1 && id <= 255 && /^[0-9a-fA-F]{64}$/.test(hex ?? "");
    });
  }, "FIELD_KEYS must be comma-separated <keyId:1-255>:<64-hex> pairs");

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_HOST: z.string().min(1).default("127.0.0.1"),
    APP_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    PUBLIC_ORIGIN: z.string().url().default("https://lifepartner24.com"),
    DESK_ORIGIN: z.string().url().default("https://desk.lifepartner24.com"),
    ALLOW_DEV_HOST_OVERRIDE: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),

    DB_PATH: z.string().min(1),
    FILES_DIR: z.string().min(1),
    BACKUP_DIR: z.string().min(1),
    LOG_DIR: z.string().min(1).optional(),

    DB_KEY: z.string().min(32, "DB_KEY must be at least 32 characters"),
    FIELD_KEYS: fieldKeysSchema,
    FILE_KEK: hexKey64Schema,
    HMAC_PEPPER: hexKey64Schema,
    OTP_HMAC_KEY: hexKey64Schema,
    URL_SIGNING_KEY: hexKey64Schema,
    BACKUP_KEY: hexKey64Schema,

    CF_ACCESS_TEAM_DOMAIN: z.string().optional(),
    CF_ACCESS_AUD: z.string().optional(),
    TURNSTILE_SITE_KEY: z.string().optional(),
    TURNSTILE_SECRET_KEY: z.string().optional(),

    SMS_PROVIDER: z.enum(["console", "dlt_http"]).default("console"),
    SMS_DAILY_BUDGET: z.coerce.number().int().min(1).max(100000).default(200),
    SMS_API_KEY: z.string().optional(),
    SMS_SENDER_ID: z.string().optional(),

    EMAIL_PROVIDER: z.enum(["console", "ses", "zeptomail", "resend"]).default("console"),
    EMAIL_FROM: z.string().email().default("noreply@lifepartner24.com"),
    EMAIL_API_KEY: z.string().optional(),

    ENABLE_AI_BIO_HELPER: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production") {
      if (data.ALLOW_DEV_HOST_OVERRIDE) {
        ctx.addIssue({
          code: "custom",
          path: ["ALLOW_DEV_HOST_OVERRIDE"],
          message: "ALLOW_DEV_HOST_OVERRIDE must be false in production",
        });
      }
      if (!data.CF_ACCESS_TEAM_DOMAIN || !data.CF_ACCESS_AUD) {
        ctx.addIssue({
          code: "custom",
          path: ["CF_ACCESS_TEAM_DOMAIN"],
          message: "CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD are required in production",
        });
      }
      if (!data.TURNSTILE_SECRET_KEY) {
        ctx.addIssue({
          code: "custom",
          path: ["TURNSTILE_SECRET_KEY"],
          message: "TURNSTILE_SECRET_KEY is required in production",
        });
      }
      if (data.SMS_PROVIDER === "console") {
        ctx.addIssue({
          code: "custom",
          path: ["SMS_PROVIDER"],
          message: "SMS_PROVIDER cannot be console in production",
        });
      }
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: NodeJS.ProcessEnv): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".") || "env"}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid server configuration: ${details}`);
  }
  return parsed.data;
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCacheForTest(): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Cannot reset env cache in production");
  }
  cachedEnv = null;
}

export function parseFieldKeys(raw: string): Map<number, Buffer> {
  const map = new Map<number, Buffer>();
  for (const part of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    const [idStr, hex] = part.split(":");
    const id = Number(idStr);
    if (!Number.isInteger(id) || !hex || !/^[0-9a-fA-F]{64}$/.test(hex)) {
      throw new Error(`Invalid FIELD_KEYS entry for keyId ${idStr ?? "unknown"}`);
    }
    map.set(id, Buffer.from(hex, "hex"));
  }
  if (map.size === 0) {
    throw new Error("FIELD_KEYS must contain at least one key");
  }
  return map;
}
