import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  productionBrowserSourceMaps: false,
  poweredByHeader: false,
  turbopack: {
    root: rootDir,
  },
  serverExternalPackages: [
    "better-sqlite3-multiple-ciphers",
    "@node-rs/argon2",
    "pino",
    "sharp",
    "pdfjs-dist",
    "@napi-rs/canvas",
  ],
  images: {
    formats: ["image/avif", "image/webp"],
  },
};

export default nextConfig;
