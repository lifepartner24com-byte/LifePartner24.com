import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS, verifyPublicFormSecurity } from "@/server/auth/http";
import { submitEventEnquiry } from "@/server/dal";

const enquirySchema = z.object({
  name: z.string().min(2).max(100),
  phone: z.string().min(10).max(20),
  email: z.string().email().max(160).optional().or(z.literal("")),
  eventType: z.string().min(2).max(120),
  eventDate: z.string().max(32).optional().or(z.literal("")),
  city: z.string().max(100).optional().or(z.literal("")),
  message: z.string().min(10).max(2000),
  consentAccepted: z.literal(true),
  turnstileToken: z.string().optional(),
  website: z.string().optional(),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const body = enquirySchema.parse(await req.json());
    const principal = await verifyPublicFormSecurity(req, body.turnstileToken, body.website);
    const result = submitEventEnquiry(principal, {
      name: body.name,
      phone: body.phone,
      email: body.email || null,
      eventType: body.eventType,
      eventDate: body.eventDate || null,
      city: body.city || null,
      message: body.message,
      consentAccepted: body.consentAccepted,
    });

    return NextResponse.json(
      {
        id: result.id,
        message: "Thank you. Our team will reach out regarding your Event Management enquiry.",
      },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    return handleApiError(err, "Unable to submit event enquiry");
  }
}
