import { Router } from "express";
import multer from "multer";
import { applyHeaders, handleApiError, NO_STORE_HEADERS } from "@/auth/http";
import { requireMemberPrincipal, requireStaffPrincipal } from "@/auth/principals";
import {
  authorizeAndReadProtectedFile,
  uploadMemberDocument,
  uploadMemberPhoto,
} from "@/dal";
import { getDefaultAvScanner } from "@/services/avScanner";
import {
  MAX_PDF_INPUT_BYTES,
  MAX_PHOTO_INPUT_BYTES,
} from "@/services/uploadPipeline";

export const uploadsRouter = Router();

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_INPUT_BYTES + 1024 },
});

const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_INPUT_BYTES + 1024 },
});

uploadsRouter.post("/api/uploads/photo", photoUpload.single("file"), async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const profileId = String(req.body?.profileId ?? "");
    const rightsDeclared = req.body?.rightsDeclared === "true";
    const file = req.file;

    if (!profileId || !file) {
      return res.status(400).json({ error: "Missing profileId or file" });
    }
    if (file.size > MAX_PHOTO_INPUT_BYTES) {
      return res.status(413).json({ error: "Photo exceeds 10 MB limit" });
    }

    const result = await uploadMemberPhoto(principal, {
      profileId,
      fileBuffer: file.buffer,
      rightsDeclared,
    });

    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(201).json(result);
  } catch (err) {
    return handleApiError(res, err, "Photo upload failed");
  }
});

uploadsRouter.post("/api/uploads/document", docUpload.single("file"), async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const profileId = String(req.body?.profileId ?? "");
    const kind = req.body?.kind === "horoscope" ? "horoscope" : "biodata_pdf";
    const rightsDeclared = req.body?.rightsDeclared === "true";
    const file = req.file;

    if (!profileId || !file) {
      return res.status(400).json({ error: "Missing profileId or file" });
    }
    if (file.size > MAX_PDF_INPUT_BYTES) {
      return res.status(413).json({ error: "PDF exceeds 5 MB limit" });
    }

    const result = await uploadMemberDocument(principal, {
      profileId,
      kind,
      fileBuffer: file.buffer,
      rightsDeclared,
      avScanner: getDefaultAvScanner(),
    });

    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(201).json(result);
  } catch (err) {
    return handleApiError(res, err, "Document upload failed");
  }
});

uploadsRouter.get("/api/files/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const variant = String(req.query.variant ?? "webp");
    const exp = Number(req.query.exp ?? "0");
    const sig = String(req.query.sig ?? "");
    const actor = req.query.actor ? String(req.query.actor) : null;
    const secFetchSite = req.headers["sec-fetch-site"]
      ? String(req.headers["sec-fetch-site"])
      : null;

    const { principal } =
      actor === "admin"
        ? await requireStaffPrincipal(req, { checkCsrf: false })
        : await requireMemberPrincipal(req, { checkCsrf: false });

    const file = await authorizeAndReadProtectedFile(principal, {
      fileId: id,
      variant,
      exp,
      sig,
      secFetchSite,
    });

    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.status(200).send(file.bytes);
  } catch (err) {
    return handleApiError(res, err, "Unable to serve file");
  }
});
