import { Router } from "express";
import { z } from "zod";
import {
  applyHeaders,
  handleApiError,
  NO_STORE_HEADERS,
  verifyPublicFormSecurity,
} from "@/auth/http";
import { buildAnonymousPrincipal } from "@/auth/principals";
import {
  checkDatabaseHealth,
  getPublicLookups,
  NotFoundError,
  readPublicShowcasePhoto,
  submitContactMessage,
  submitEventEnquiry,
} from "@/dal";
import { generateId } from "@/services/crypto";

export const publicRouter = Router();

publicRouter.get("/api/health", async (_req, res) => {
  try {
    await checkDatabaseHealth({
      kind: "system",
      job: "healthcheck",
      requestId: generateId(),
    });
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ ok: true, service: "lifepartner24" });
  } catch {
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).json({ ok: false });
  }
});

publicRouter.get("/api/lookups", async (req, res) => {
  try {
    const principal = buildAnonymousPrincipal(req);
    const lookups = await getPublicLookups(principal);
    res.setHeader("Cache-Control", "public, max-age=300");
    return res.status(200).json({ lookups });
  } catch (err) {
    return handleApiError(res, err, "Unable to load lookups");
  }
});

publicRouter.get("/api/public/photos/:id", async (req, res) => {
  try {
    const anon = buildAnonymousPrincipal(req);
    const file = await readPublicShowcasePhoto(anon, req.params.id);
    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Cache-Control", "public, max-age=300");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.status(200).send(file.bytes);
  } catch (err) {
    if (err instanceof NotFoundError) {
      return res.status(404).json({ error: err.message });
    }
    return res.status(500).json({ error: "Unable to serve photo" });
  }
});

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

publicRouter.post("/api/forms/contact", async (req, res) => {
  try {
    const body = contactSchema.parse(req.body);
    const principal = await verifyPublicFormSecurity(req, body.turnstileToken, body.website, {
      requireTurnstile: false,
    });
    const result = await submitContactMessage(principal, {
      name: body.name,
      phone: body.phone,
      email: body.email || null,
      topic: body.topic,
      message: body.message,
      consentAccepted: body.consentAccepted,
    });

    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(201).json({
      id: result.id,
      message: "Thank you. Our registration desk will get back to you.",
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to submit contact message");
  }
});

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

publicRouter.post("/api/forms/event-enquiry", async (req, res) => {
  try {
    const body = enquirySchema.parse(req.body);
    const principal = await verifyPublicFormSecurity(req, body.turnstileToken, body.website, {
      requireTurnstile: false,
    });
    const result = await submitEventEnquiry(principal, {
      name: body.name,
      phone: body.phone,
      email: body.email || null,
      eventType: body.eventType,
      eventDate: body.eventDate || null,
      city: body.city || null,
      message: body.message,
      consentAccepted: body.consentAccepted,
    });

    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(201).json({
      id: result.id,
      message: "Thank you. Our team will reach out regarding your Event Management enquiry.",
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to submit event enquiry");
  }
});
