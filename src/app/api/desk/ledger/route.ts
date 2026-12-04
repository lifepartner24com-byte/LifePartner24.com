import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireStaffPrincipal } from "@/server/auth/principals";
import {
  listStaffLedgerEntries,
  recordLedgerReceiptDal,
  recordRefundDal,
  requestLedgerVoidDal,
  verifyLedgerReceiptDal,
  verifyLedgerVoidDal,
  verifyRefundDal,
} from "@/server/dal";

const ledgerActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("record"),
    caseId: z.string().min(4).max(64),
    planId: z.string().min(2).max(64),
    amountPaise: z.number().int().positive(),
    mode: z.enum(["upi", "bank_transfer", "cash"]),
    transactionRef: z.string().max(40).optional().nullable(),
    receivedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    notes: z.string().max(400).optional().nullable(),
    amountOverrideReason: z.string().max(400).optional().nullable(),
  }),
  z.object({
    action: z.literal("verify"),
    entryId: z.string().min(4).max(64),
  }),
  z.object({
    action: z.literal("request_void"),
    entryId: z.string().min(4).max(64),
    voidReason: z.string().min(4).max(400),
  }),
  z.object({
    action: z.literal("verify_void"),
    entryId: z.string().min(4).max(64),
  }),
  z.object({
    action: z.literal("record_refund"),
    ledgerEntryId: z.string().min(4).max(64),
    amountPaise: z.number().int().positive(),
    mode: z.enum(["upi", "bank_transfer", "cash"]),
    transactionRef: z.string().max(40).optional().nullable(),
    reason: z.string().min(4).max(400),
    refundedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  z.object({
    action: z.literal("verify_refund"),
    refundId: z.string().min(4).max(64),
  }),
]);

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const url = new URL(req.url);
    const status = url.searchParams.get("status") ?? undefined;
    const data = listStaffLedgerEntries(principal, { status });
    return NextResponse.json(data, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load ledger");
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = ledgerActionSchema.parse(await req.json());

    if (body.action === "record") {
      const entry = recordLedgerReceiptDal(principal, body);
      return NextResponse.json({ entry }, { status: 201, headers: NO_STORE_HEADERS });
    }
    if (body.action === "verify") {
      const entry = verifyLedgerReceiptDal(principal, body.entryId);
      return NextResponse.json({ entry }, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (body.action === "request_void") {
      const entry = requestLedgerVoidDal(principal, body.entryId, body.voidReason);
      return NextResponse.json({ entry }, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (body.action === "verify_void") {
      const entry = verifyLedgerVoidDal(principal, body.entryId);
      return NextResponse.json({ entry }, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (body.action === "record_refund") {
      const refund = recordRefundDal(principal, body);
      return NextResponse.json({ refund }, { status: 201, headers: NO_STORE_HEADERS });
    }
    const refund = verifyRefundDal(principal, body.refundId);
    return NextResponse.json({ refund }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to update ledger");
  }
}
