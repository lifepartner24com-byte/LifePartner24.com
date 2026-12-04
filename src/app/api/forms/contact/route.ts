import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS, verifyPublicFormSecurity } from "@/server/auth/http";
import { submitContactMessage } from "@/server/dal";

const contactSchema = z.object({
  name: z.string().min(2).max(100),
  phone: z.string().min(10).max(20),
  email: z.string().email().max(160).optional().or(z.literal("")),
  topic: z.string().min(2).max(120),
  message: z.string().min(10).max(2000),
  consentAccepted: z.literal(true),
  turnstileToken: z.string().optional(),
  website: z.string().optional(),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const body = contactSchema.parse(await req.json());
    const principal = await verifyPublicFormSecurity(req, body.turnstileToken, body.website);
    const result = submitContactMessage(principal, {
      name: body.name,
      phone: body.phone,
      email: body.email || null,
      topic: body.topic,
      message: body.message,
      consentAccepted: body.consentAccepted,
    });

    return NextResponse.json(
      { id: result.id, message: "Thank you. Our registration desk will get back to you." },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    return handleApiError(err, "Unable to submit contact message");
  }
}
