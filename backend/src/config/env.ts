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
    LP_TEMP_DEPLOYMENT_MODE: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_HOST: z.string().min(1).default("0.0.0.0"),
    APP_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    PORT: z.coerce.number().int().min(1).max(65535).optional(),
    PUBLIC_ORIGIN: z.string().url().default("https://lifepartner24.com"),
    DESK_ORIGIN: z.string().url().default("https://desk.lifepartner24.com"),
    FRONTEND_ORIGIN: z.string().url().default("http://127.0.0.1:3000"),
    ALLOW_DEV_HOST_OVERRIDE: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    INTERNAL_PROXY_SECRET: z.string().optional(),

    MONGODB_URI: z.string().min(1),
    MONGODB_DB_NAME: z.string().min(1).default("lifepartner24"),
    MONGODB_TRANSACTIONS: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),

    BACKUP_DIR: z.string().min(1).default("./backups"),
    LOG_DIR: z.string().min(1).optional(),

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
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().optional(),

    SMS_PROVIDER: z.enum(["console", "dlt_http"]).default("console"),
    SMS_DAILY_BUDGET: z.coerce.number().int().min(1).max(100000).default(200),
    SMS_API_KEY: z.string().optional(),
    SMS_SENDER_ID: z.string().optional(),
    SMS_TEMPLATE_ID: z.string().optional(),
    SMS_API_URL: z.string().url().optional(),

    EMAIL_PROVIDER: z.enum(["console", "smtp"]).default("console"),
    EMAIL_FROM: z.string().min(3).default("Lifepartner24 <lifepartner.com@gmail.com>"),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),

    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),

    ENABLE_AI_BIO_HELPER: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && !data.LP_TEMP_DEPLOYMENT_MODE) {
      if (data.ALLOW_DEV_HOST_OVERRIDE) {
        ctx.addIssue({
          code: "custom",
          path: ["ALLOW_DEV_HOST_OVERRIDE"],
          message: "ALLOW_DEV_HOST_OVERRIDE must be false in production",
        });
      }
      if (!data.TURNSTILE_SECRET_KEY) {
        ctx.addIssue({
          code: "custom",
          path: ["TURNSTILE_SECRET_KEY"],
          message: "TURNSTILE_SECRET_KEY is required in production",
        });
      }
      if (data.EMAIL_PROVIDER !== "smtp" || !data.SMTP_HOST) {
        ctx.addIssue({
          code: "custom",
          path: ["EMAIL_PROVIDER"],
          message: "EMAIL_PROVIDER=smtp with SMTP_HOST is required in production (password reset email)",
        });
      }
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: NodeJS.ProcessEnv): AppEnv {
  const preview = raw.LP_TEMP_DEPLOYMENT_MODE === "true";
  const normalized: NodeJS.ProcessEnv = preview
    ? {
        ...raw,
        MONGODB_URI: raw.MONGODB_URI ?? "mongodb://127.0.0.1:27017/lifepartner24_preview",
        MONGODB_DB_NAME: raw.MONGODB_DB_NAME ?? "lifepartner24_preview",
        BACKUP_DIR: raw.BACKUP_DIR ?? "./backups",
        LOG_DIR: raw.LOG_DIR ?? "./logs",
        FIELD_KEYS: raw.FIELD_KEYS ?? `1:${"0".repeat(64)}`,
        FILE_KEK: raw.FILE_KEK ?? "0".repeat(64),
        HMAC_PEPPER: raw.HMAC_PEPPER ?? "0".repeat(64),
        OTP_HMAC_KEY: raw.OTP_HMAC_KEY ?? "0".repeat(64),
        URL_SIGNING_KEY: raw.URL_SIGNING_KEY ?? "0".repeat(64),
        BACKUP_KEY: raw.BACKUP_KEY ?? "0".repeat(64),
        EMAIL_PROVIDER: raw.EMAIL_PROVIDER ?? "console",
        SMS_PROVIDER: raw.SMS_PROVIDER ?? "console",
      }
    : raw;

  const parsed = envSchema.safeParse(normalized);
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
    if (!Number.isInteger(id) || id < 1 || id > 255 || !hex) {
      throw new Error(`Invalid FIELD_KEYS entry: ${part}`);
    }
    map.set(id, Buffer.from(hex, "hex"));
  }
  return map;
}
