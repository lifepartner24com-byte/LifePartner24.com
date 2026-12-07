import dns from "node:dns";
import { isTemporaryDeploymentMode } from "@/config/deployment";
import { getEnv } from "@/config/env";
import { closeDbConnection, getDbConnection } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { logger } from "@/security/logger";
import { createApp } from "./app";

async function main() {
  const env = getEnv();
  if (env.NODE_ENV !== "production") {
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
  }

  if (!isTemporaryDeploymentMode()) {
    const conn = await getDbConnection();
    await runMigrations(conn);
    logger.info({ dbName: env.MONGODB_DB_NAME }, "MongoDB connected and indexes verified");
  }

  const app = createApp();
  const port = env.PORT ?? env.APP_PORT;
  const host = env.APP_HOST;

  const server = app.listen(port, host, () => {
    logger.info({ host, port }, "Lifepartner24 backend server listening");
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down backend server");
    server.close(async () => {
      await closeDbConnection();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  logger.error({ err }, "Backend failed to start");
  process.exit(1);
});
