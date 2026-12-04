import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireStaffPrincipal } from "@/server/auth/principals";
import {
  adminHandlePrivacyRequest,
  adminListAuditLogs,
  adminRunRetentionJob,
  adminUpsertContentPage,
  adminUpsertFaq,
  adminUpsertLookupItem,
  adminUpsertPlan,
  adminUpsertSetting,
  adminUpsertSuccessStory,
  createStaffUser,
  getAdminOverview,
  updateStaffRoles,
} from "@/server/dal";

const adminActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_staff"),
    username: z.string().min(3).max(40),
    displayName: z.string().min(2).max(80),
    email: z.string().email().max(160),
    password: z.string().min(12).max(128),
    roleKeys: z
      .array(z.enum(["registration_desk", "matchmaker", "accounts", "admin"]))
      .min(1),
    workLocation: z.enum(["office", "home", "both"]).optional(),
  }),
  z.object({
    action: z.literal("update_roles"),
    targetStaffId: z.string().min(4).max(64),
    roleKeys: z
      .array(z.enum(["registration_desk", "matchmaker", "accounts", "admin"]))
      .min(1),
  }),
  z.object({
    action: z.literal("upsert_content"),
    slug: z.enum(["about"]),
    locale: z.enum(["en", "te", "hi"]).default("en"),
    title: z.string().min(2).max(160),
    bodyMd: z.string().min(10).max(20000),
    status: z.enum(["draft", "published"]),
  }),
  z.object({
    action: z.literal("upsert_faq"),
    id: z.string().max(64).optional(),
    category: z.string().max(64).default("general"),
    question: z.string().min(5).max(300),
    answerMd: z.string().min(5).max(4000),
    sortOrder: z.number().int().min(0).max(999).default(0),
    published: z.boolean(),
  }),
  z.object({
    action: z.literal("upsert_story"),
    id: z.string().max(64).optional(),
    title: z.string().min(3).max(200),
    summaryMd: z.string().min(10).max(4000),
    consentEvidenceRef: z.string().min(3).max(200),
    published: z.boolean(),
  }),
  z.object({
    action: z.literal("upsert_plan"),
    id: z.string().max(64).optional(),
    key: z.string().min(2).max(40),
    name: z.string().min(2).max(80),
    pricePaise: z.number().int().positive(),
    validityDays: z.number().int().positive(),
    inclusions: z.array(z.string().max(200)).min(1),
    isPublic: z.boolean(),
    active: z.boolean(),
    sortOrder: z.number().int().default(0),
  }),
  z.object({
    action: z.literal("upsert_lookup"),
    id: z.string().max(64).optional(),
    listKey: z.string().min(2).max(40),
    parentId: z.string().max(64).optional().nullable(),
    labelEn: z.string().min(1).max(120),
    labelTe: z.string().max(120).optional().nullable(),
    labelHi: z.string().max(120).optional().nullable(),
    rank: z.number().int().default(0),
    active: z.boolean(),
  }),
  z.object({
    action: z.literal("upsert_setting"),
    key: z.string().min(2).max(64),
    value: z.unknown(),
  }),
  z.object({
    action: z.literal("retention_run"),
    jobKey: z.enum(["abandoned_drafts", "expired_exports"]),
    mode: z.enum(["preview", "execute"]),
    previewRunId: z.string().max(64).optional().nullable(),
    confirmText: z.string().max(40).optional().nullable(),
  }),
  z.object({
    action: z.literal("handle_privacy_request"),
    requestId: z.string().min(4).max(64),
    status: z.enum(["in_progress", "completed", "rejected"]),
    legalHoldReason: z.string().max(400).optional().nullable(),
  }),
]);

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const url = new URL(req.url);
    if (url.searchParams.get("view") === "audit") {
      const actionFilter = url.searchParams.get("action") ?? undefined;
      const logs = adminListAuditLogs(principal, { actionFilter });
      return NextResponse.json({ auditLogs: logs }, { status: 200, headers: NO_STORE_HEADERS });
    }
    const overview = getAdminOverview(principal);
    return NextResponse.json(overview, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load admin console");
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = adminActionSchema.parse(await req.json());

    if (body.action === "create_staff") {
      const res = await createStaffUser(principal, body);
      return NextResponse.json(res, { status: 201, headers: NO_STORE_HEADERS });
    }
    if (body.action === "update_roles") {
      updateStaffRoles(principal, body);
      return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (body.action === "upsert_content") {
      adminUpsertContentPage(principal, body);
      return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (body.action === "upsert_faq") {
      const res = adminUpsertFaq(principal, body);
      return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (body.action === "upsert_story") {
      const res = adminUpsertSuccessStory(principal, body);
      return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (body.action === "upsert_plan") {
      const res = adminUpsertPlan(principal, body);
      return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (body.action === "upsert_lookup") {
      const res = adminUpsertLookupItem(principal, body);
      return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (body.action === "upsert_setting") {
      adminUpsertSetting(principal, body.key, body.value);
      return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (body.action === "retention_run") {
      const res = adminRunRetentionJob(principal, body);
      return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
    }

    adminHandlePrivacyRequest(principal, body.requestId, body);
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to execute admin action");
  }
}
