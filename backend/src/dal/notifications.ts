import type { Db } from "mongodb";
import { getCollections } from "@/db/collections";
import { generateId } from "@/services/crypto";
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

export async function enqueueNotificationInTx(
  _principal: Principal,
  db: Db,
  input: {
    accountId: string;
    templateKey: string;
    channel: "sms" | "email" | "whatsapp" | "in_app";
    vars: NotificationTemplateVars;
    now?: number;
  },
): Promise<{ id: string; suppressed: boolean }> {
  const now = input.now ?? Date.now();
  const { notificationTemplates, notificationPreferences, notifications } = getCollections(db);

  for (const key of Object.keys(input.vars)) {
    if (!ALLOWED_VAR_KEYS.has(key)) {
      throw new Error(`Forbidden notification variable '${key}'`);
    }
  }

  const tpl = await notificationTemplates.findOne({
    key: input.templateKey,
    channel: input.channel,
  });

  if (tpl) {
    renderAllowedTemplate(tpl.body, input.vars);
  }

  const optOut = await notificationPreferences.findOne({
    accountId: input.accountId,
    channel: input.channel,
    category: "service",
  });

  const suppressed = Boolean(optOut?.optedOutAt);
  const id = generateId();

  await notifications.insertOne({
    _id: id,
    id,
    accountId: input.accountId,
    templateKey: input.templateKey,
    channel: input.channel,
    vars: JSON.stringify(input.vars),
    status: suppressed ? "suppressed" : "queued",
    providerMessageId: null,
    attempts: 0,
    nextAttemptAt: now,
    errorCode: null,
    createdAt: now,
    sentAt: null,
    deliveredAt: null,
    readAt: null,
  });

  return { id, suppressed };
}
