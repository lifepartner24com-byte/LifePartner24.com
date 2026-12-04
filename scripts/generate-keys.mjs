import crypto from "node:crypto";

const keys = {
  DB_KEY: crypto.randomBytes(32).toString("hex"),
  FIELD_KEYS: `1:${crypto.randomBytes(32).toString("hex")}`,
  FILE_KEK: crypto.randomBytes(32).toString("hex"),
  HMAC_PEPPER: crypto.randomBytes(32).toString("hex"),
  OTP_HMAC_KEY: crypto.randomBytes(32).toString("hex"),
  URL_SIGNING_KEY: crypto.randomBytes(32).toString("hex"),
  BACKUP_KEY: crypto.randomBytes(32).toString("hex"),
};

console.log("# Copy these into your local .env or DPAPI secret store. NEVER commit them.");
for (const [k, v] of Object.entries(keys)) {
  console.log(`${k}=${v}`);
}
