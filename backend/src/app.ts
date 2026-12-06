import express from "express";
import { isTemporaryDeploymentMode } from "@/config/deployment";
import { logger } from "@/security/logger";
import { accountRouter } from "@/routes/account";
import { adminRouter } from "@/routes/admin";
import { authRouter } from "@/routes/auth";
import { internalSsrRouter } from "@/routes/internalSsr";
import { publicRouter } from "@/routes/public";
import { uploadsRouter } from "@/routes/uploadsAndFiles";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  // Baseline security headers on API responses
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  app.use((req, res, next) => {
    if (isTemporaryDeploymentMode() && req.path.startsWith("/api/") && req.path !== "/api/health") {
      res.setHeader("Cache-Control", "no-store");
      return res.status(503).json({
        error: "This service is unavailable in the temporary public preview.",
      });
    }
    return next();
  });

  app.use(express.json({ limit: "1mb" }));

  app.use(publicRouter);
  app.use(authRouter);
  app.use(accountRouter);
  app.use(uploadsRouter);
  app.use(adminRouter);
  app.use(internalSsrRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      logger.error(
        { errMessage: err instanceof Error ? err.message : "unknown" },
        "Unhandled express error",
      );
      if (res.headersSent) return;
      res.status(500).json({ error: "Internal server error" });
    },
  );

  return app;
}
