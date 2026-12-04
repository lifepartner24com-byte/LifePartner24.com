import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createCanvas, DOMMatrix, ImageData, Path2D } from "@napi-rs/canvas";
import sharp from "sharp";
import { getEnv } from "@/server/config/env";
import { generateId, hmacKeyedHash, timingSafeEqualBuffers } from "./crypto";
import type { AvScanner } from "./avScanner";

export const MAX_PHOTO_INPUT_BYTES = 10 * 1024 * 1024; // 10 MB
export const MIN_PHOTO_SHORT_EDGE_PX = 600;
export const MAX_PHOTO_OUTPUT_DIM_PX = 1600;
export const MAX_DECODE_PIXELS = 40_000_000; // 40 MP decompression bomb guard

export const MAX_PDF_INPUT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PDF_PAGES = 10;

export type AllowedInputMime =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/heic"
  | "application/pdf";

export function detectMagicMime(buf: Buffer): AllowedInputMime | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  // HEIC / HEIF ISO BMFF: ....ftypheic / ftypheix / ftypmif1
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii");
    if (
      brand === "heic" ||
      brand === "heix" ||
      brand === "hevc" ||
      brand === "mif1" ||
      brand === "msf1"
    ) {
      return "image/heic";
    }
  }

  // PDF: %PDF-
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") {
    return "application/pdf";
  }

  return null;
}

export function encryptAndStoreFile(
  plaintextBytes: Buffer,
  filesDirOverride?: string,
): { fileKey: string; wrappedDek: Buffer } {
  const env = getEnv();
  const filesDir = filesDirOverride ?? env.FILES_DIR;
  const kek = Buffer.from(env.FILE_KEK, "hex");

  const fileKey = generateId();
  const shard = fileKey.slice(0, 2);
  const dir = path.join(filesDir, shard);
  fs.mkdirSync(dir, { recursive: true });

  const dek = crypto.randomBytes(32);
  const fileNonce = crypto.randomBytes(12);
  const fileCipher = crypto.createCipheriv("aes-256-gcm", dek, fileNonce);
  fileCipher.setAAD(Buffer.from(fileKey, "utf8"));
  const fileCt = Buffer.concat([fileCipher.update(plaintextBytes), fileCipher.final()]);
  const fileTag = fileCipher.getAuthTag();

  fs.writeFileSync(path.join(dir, `${fileKey}.bin`), Buffer.concat([fileNonce, fileCt, fileTag]));

  // Wrap per-file DEK with FILE_KEK
  const wrapNonce = crypto.randomBytes(12);
  const wrapCipher = crypto.createCipheriv("aes-256-gcm", kek, wrapNonce);
  wrapCipher.setAAD(Buffer.from(`dek:${fileKey}`, "utf8"));
  const wrappedCt = Buffer.concat([wrapCipher.update(dek), wrapCipher.final()]);
  const wrapTag = wrapCipher.getAuthTag();

  return {
    fileKey,
    wrappedDek: Buffer.concat([wrapNonce, wrappedCt, wrapTag]),
  };
}

export function readAndDecryptFile(
  fileKey: string,
  wrappedDek: Buffer,
  filesDirOverride?: string,
): Buffer {
  const env = getEnv();
  const filesDir = filesDirOverride ?? env.FILES_DIR;
  const kek = Buffer.from(env.FILE_KEK, "hex");

  if (wrappedDek.length < 12 + 32 + 16) {
    throw new Error("Invalid wrapped DEK");
  }
  const wrapNonce = wrappedDek.subarray(0, 12);
  const wrapTag = wrappedDek.subarray(wrappedDek.length - 16);
  const wrappedCt = wrappedDek.subarray(12, wrappedDek.length - 16);

  const unwrap = crypto.createDecipheriv("aes-256-gcm", kek, wrapNonce);
  unwrap.setAAD(Buffer.from(`dek:${fileKey}`, "utf8"));
  unwrap.setAuthTag(wrapTag);
  const dek = Buffer.concat([unwrap.update(wrappedCt), unwrap.final()]);

  const shard = fileKey.slice(0, 2);
  const diskPath = path.join(filesDir, shard, `${fileKey}.bin`);
  const raw = fs.readFileSync(diskPath);
  if (raw.length < 12 + 16) {
    throw new Error("Encrypted file payload corrupted");
  }
  const fileNonce = raw.subarray(0, 12);
  const fileTag = raw.subarray(raw.length - 16);
  const fileCt = raw.subarray(12, raw.length - 16);

  const decipher = crypto.createDecipheriv("aes-256-gcm", dek, fileNonce);
  decipher.setAAD(Buffer.from(fileKey, "utf8"));
  decipher.setAuthTag(fileTag);
  return Buffer.concat([decipher.update(fileCt), decipher.final()]);
}

export async function computeDhashBands(
  inputBuffer: Buffer,
): Promise<{ phash53: number; bands: [number, number, number, number] }> {
  const raw = await sharp(inputBuffer)
    .grayscale()
    .resize(9, 8, { fit: "fill" })
    .raw()
    .toBuffer();

  let hash = 0n;
  let bit = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = raw[y * 9 + x]!;
      const right = raw[y * 9 + x + 1]!;
      if (left > right) {
        hash |= 1n << bit;
      }
      bit += 1n;
    }
  }

  const bands: [number, number, number, number] = [
    Number(hash & 0xffffn),
    Number((hash >> 16n) & 0xffffn),
    Number((hash >> 32n) & 0xffffn),
    Number((hash >> 48n) & 0xffffn),
  ];
  const phash53 = Number(hash & 0x1fffffffffffffn);
  return { phash53, bands };
}

export function hammingDistanceBands(
  a: [number, number, number, number],
  b: [number, number, number, number],
): number {
  let dist = 0;
  for (let i = 0; i < 4; i++) {
    let x = a[i]! ^ b[i]!;
    while (x > 0) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

export interface ProcessedPhotoOutput {
  primaryFileKey: string;
  primaryWrappedDek: Buffer;
  variants: {
    webp: { fileKey: string; wrappedDek: Buffer; bytes: number };
    avif: { fileKey: string; wrappedDek: Buffer; bytes: number };
  };
  width: number;
  height: number;
  sha256: Buffer;
  phash53: number;
  bands: [number, number, number, number];
}

export async function processPhotoUpload(
  inputBuf: Buffer,
  options: { filesDir?: string } = {},
): Promise<ProcessedPhotoOutput> {
  if (inputBuf.length === 0 || inputBuf.length > MAX_PHOTO_INPUT_BYTES) {
    throw new Error("Photo size must be between 1 byte and 10 MB");
  }

  const magic = detectMagicMime(inputBuf);
  if (
    magic !== "image/jpeg" &&
    magic !== "image/png" &&
    magic !== "image/webp" &&
    magic !== "image/heic"
  ) {
    throw new Error("Unsupported image format; only JPEG, PNG, WebP, or HEIC allowed");
  }

  const pipeline = sharp(inputBuf, {
    limitInputPixels: MAX_DECODE_PIXELS,
    failOn: "error",
  }).rotate();

  const meta = await pipeline.metadata();
  const rawW = meta.width ?? 0;
  const rawH = meta.height ?? 0;
  if (Math.min(rawW, rawH) < MIN_PHOTO_SHORT_EDGE_PX) {
    throw new Error(`Photo short edge must be at least ${MIN_PHOTO_SHORT_EDGE_PX}px`);
  }

  // Re-encode strips ALL EXIF/GPS/XMP metadata because .withMetadata() is NOT called
  const resized = pipeline.resize({
    width: MAX_PHOTO_OUTPUT_DIM_PX,
    height: MAX_PHOTO_OUTPUT_DIM_PX,
    fit: "inside",
    withoutEnlargement: true,
  });

  const webpRes = await resized
    .clone()
    .webp({ quality: 84 })
    .toBuffer({ resolveWithObject: true });

  const avifRes = await resized
    .clone()
    .avif({ quality: 55 })
    .toBuffer({ resolveWithObject: true });

  const sha256 = crypto.createHash("sha256").update(webpRes.data).digest();
  const { phash53, bands } = await computeDhashBands(webpRes.data);

  const webpStored = encryptAndStoreFile(webpRes.data, options.filesDir);
  const avifStored = encryptAndStoreFile(avifRes.data, options.filesDir);

  return {
    primaryFileKey: webpStored.fileKey,
    primaryWrappedDek: webpStored.wrappedDek,
    variants: {
      webp: { ...webpStored, bytes: webpRes.data.length },
      avif: { ...avifStored, bytes: avifRes.data.length },
    },
    width: webpRes.info.width,
    height: webpRes.info.height,
    sha256,
    phash53,
    bands,
  };
}

export interface ProcessedPdfCdrOutput {
  primaryFileKey: string;
  primaryWrappedDek: Buffer;
  originalSha256: Buffer;
  pageCount: number;
  pages: Array<{ page: number; fileKey: string; wrappedDek: Buffer; width: number; height: number }>;
  avEngine: string;
}

function ensureNodeCanvasGlobals() {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.DOMMatrix === "undefined") g.DOMMatrix = DOMMatrix;
  if (typeof g.ImageData === "undefined") g.ImageData = ImageData;
  if (typeof g.Path2D === "undefined") g.Path2D = Path2D;
}

export async function processDocumentPdfUpload(
  inputBuf: Buffer,
  avScanner: AvScanner,
  options: { filesDir?: string } = {},
): Promise<ProcessedPdfCdrOutput> {
  if (inputBuf.length === 0 || inputBuf.length > MAX_PDF_INPUT_BYTES) {
    throw new Error("PDF size must be between 1 byte and 5 MB");
  }

  const magic = detectMagicMime(inputBuf);
  if (magic !== "application/pdf") {
    throw new Error("Invalid PDF file signature");
  }

  // Write to quarantine temp file for AV scan and CDR, then always unlink
  const quarantineDir = fs.mkdtempSync(path.join(os.tmpdir(), "lp24-quarantine-"));
  const quarantinePath = path.join(quarantineDir, `${generateId()}.pdf`);

  try {
    fs.writeFileSync(quarantinePath, inputBuf);
    const avRes = await avScanner.scanFile(quarantinePath);
    if (avRes.status !== "clean") {
      throw new Error(`Document rejected by AV scan (${avRes.status}): ${avRes.detail ?? ""}`);
    }

    const originalSha256 = crypto.createHash("sha256").update(inputBuf).digest();

    ensureNodeCanvasGlobals();
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const workerFile = path.join(
      process.cwd(),
      "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
    );
    if (fs.existsSync(workerFile)) {
      pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerFile).href;
    }

    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(inputBuf),
      useWorkerFetch: false,
      disableFontFace: true,
      useSystemFonts: false,
      disableAutoFetch: true,
      disableStream: true,
      enableXfa: false,
      verbosity: 0,
    });

    const pdfDoc = await loadingTask.promise;
    try {
      if (pdfDoc.numPages < 1 || pdfDoc.numPages > MAX_PDF_PAGES) {
        throw new Error(`PDF must contain between 1 and ${MAX_PDF_PAGES} pages`);
      }

      const pages: ProcessedPdfCdrOutput["pages"] = [];
      for (let pageNo = 1; pageNo <= pdfDoc.numPages; pageNo++) {
        const page = await pdfDoc.getPage(pageNo);
        const viewport = page.getViewport({ scale: 1.5 });
        const w = Math.max(1, Math.ceil(viewport.width));
        const h = Math.max(1, Math.ceil(viewport.height));
        const canvas = createCanvas(w, h);
        const ctx = canvas.getContext("2d");

        await page.render({
          canvas: canvas as unknown as HTMLCanvasElement,
          canvasContext: ctx as unknown as CanvasRenderingContext2D,
          viewport,
        }).promise;

        const pngBuf = canvas.toBuffer("image/png");
        const webpBuf = await sharp(pngBuf)
          .resize({ width: 1600, height: 2200, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 84 })
          .toBuffer();

        const stored = encryptAndStoreFile(webpBuf, options.filesDir);
        pages.push({
          page: pageNo,
          fileKey: stored.fileKey,
          wrappedDek: stored.wrappedDek,
          width: w,
          height: h,
        });
      }

      return {
        primaryFileKey: pages[0]!.fileKey,
        primaryWrappedDek: pages[0]!.wrappedDek,
        originalSha256,
        pageCount: pages.length,
        pages,
        avEngine: avRes.engine,
      };
    } finally {
      await pdfDoc.cleanup();
      await loadingTask.destroy();
    }
  } finally {
    // Original PDF never persists beyond quarantine
    fs.rmSync(quarantineDir, { recursive: true, force: true });
  }
}

export function signFileAccessUrl(
  fileId: string,
  principalSessionId: string,
  variant: string,
  ttlSeconds = 60,
  nowMs = Date.now(),
): { exp: number; sig: string; url: string } {
  const env = getEnv();
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;
  const sig = hmacKeyedHash(
    env.URL_SIGNING_KEY,
    `${fileId}|${principalSessionId}|${variant}|${exp}`,
  ).toString("base64url");
  return {
    exp,
    sig,
    url: `/api/files/${encodeURIComponent(fileId)}?variant=${encodeURIComponent(variant)}&exp=${exp}&sig=${encodeURIComponent(sig)}`,
  };
}

export function verifyFileAccessSignature(
  fileId: string,
  principalSessionId: string,
  variant: string,
  exp: number,
  sig: string,
  nowMs = Date.now(),
): boolean {
  const env = getEnv();
  if (!Number.isInteger(exp) || exp < Math.floor(nowMs / 1000)) {
    return false;
  }
  const expected = hmacKeyedHash(
    env.URL_SIGNING_KEY,
    `${fileId}|${principalSessionId}|${variant}|${exp}`,
  ).toString("base64url");
  return timingSafeEqualBuffers(
    Buffer.from(expected, "utf8"),
    Buffer.from(sig, "utf8"),
  );
}
