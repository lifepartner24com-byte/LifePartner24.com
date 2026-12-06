import { and, eq } from "drizzle-orm";
import type { AppDb } from "@/server/db/client";
import {
  notificationPreferences,
  notifications,
  notificationTemplates,
} from "@/server/db/schema";
import { generateId } from "@/server/services/crypto";
import type { Principal } from "./types";

const ALLOWED_VAR_KEYS = new Set(["otp", "ref", "sla"]);

export type NotificationTemplateVars = Record<string, string>;

function renderAllowedTemplate(template: string, vars: NotificationTemplateVars): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) => {
    if (!ALLOWED_VAR_KEYS.has(key)) {
      throw new Error(`Disallowed notification template variable: ${key}`);
    }
    return vars[key] ?? "";
  });
}

export function enqueueNotificationInTx(
  _principal: Principal,
  db: AppDb,
  input: {
    accountId: string;
    templateKey: string;
    channel: "sms" | "email" | "whatsapp" | "in_app";
    vars: NotificationTemplateVars;
    now?: number;
  },
): { id: string; suppressed: boolean } {
  const now = input.now ?? Date.now();

  for (const key of Object.keys(input.vars)) {
    if (!ALLOWED_VAR_KEYS.has(key)) {
      throw new Error(`Forbidden notification variable '${key}'`);
    }
  }

  const tpl = db
    .select()
    .from(notificationTemplates)
    .where(
      and(
        eq(notificationTemplates.key, input.templateKey),
        eq(notificationTemplates.channel, input.channel),
      ),
    )
    .get();

  if (tpl) {
    renderAllowedTemplate(tpl.body, input.vars);
  }

  const optOut = db
    .select()
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.accountId, input.accountId),
        eq(notificationPreferences.channel, input.channel),
        eq(notificationPreferences.category, "service"),
      ),
    )
    .get();

  const suppressed = Boolean(optOut?.optedOutAt);
  const id = generateId();

  db.insert(notifications)
    .values({
      id,
      accountId: input.accountId,
      templateKey: input.templateKey,
      channel: input.channel,
      vars: JSON.stringify(input.vars),
      status: suppressed ? "suppressed" : "queued",
      attempts: 0,
      nextAttemptAt: now,
      createdAt: now,
    })
    .run();

  return { id, suppressed };
}
