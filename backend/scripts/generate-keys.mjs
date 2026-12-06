import crypto from "node:crypto";

const keys = {
  FIELD_KEYS: `1:${crypto.randomBytes(32).toString("hex")}`,
  FILE_KEK: crypto.randomBytes(32).toString("hex"),
  HMAC_PEPPER: crypto.randomBytes(32).toString("hex"),
  OTP_HMAC_KEY: crypto.randomBytes(32).toString("hex"),
  URL_SIGNING_KEY: crypto.randomBytes(32).toString("hex"),
  BACKUP_KEY: crypto.randomBytes(32).toString("hex"),
  INTERNAL_PROXY_SECRET: crypto.randomBytes(32).toString("hex"),
};

console.log("# Copy these into your backend .env (and INTERNAL_PROXY_SECRET into frontend .env). NEVER commit them.");
for (const [k, v] of Object.entries(keys)) {
  console.log(`${k}=${v}`);
}
