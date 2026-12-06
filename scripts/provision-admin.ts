import readline from "node:readline";
import { ADMIN_EMAIL } from "@/server/config/admin";
import { provisionSingleAdmin } from "@/server/dal";
import { getDbConnection } from "@/server/db/client";
import { runMigrations } from "@/server/db/migrate";
import { generateId } from "@/server/services/crypto";

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const stdin = process.stdin;
    let muted = false;
    const onData = (char: Buffer) => {
      const s = char.toString("utf8");
      if (s === "\n" || s === "\r" || s === "\u0004") {
        muted = false;
        stdin.removeListener("data", onData);
      } else if (muted) {
        process.stdout.write("\x1B[2K\x1B[200D" + question + "*".repeat(rl.line.length));
      }
    };
    process.stdout.write(question);
    muted = true;
    stdin.on("data", onData);
    rl.question("", (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

async function main() {
  const conn = getDbConnection();
  try {
    runMigrations(conn);

    let password = process.env.ADMIN_INIT_PASSWORD ?? "";
    if (!password) {
      password = await promptHidden(
        `Enter initial password for ${ADMIN_EMAIL} (min 12 chars): `,
      );
      const confirm = await promptHidden("Confirm administrator password: ");
      if (password !== confirm) {
        console.error("Error: Passwords do not match.");
        process.exitCode = 1;
        return;
      }
    }

    const res = await provisionSingleAdmin(
      { kind: "system", job: "admin-provision", requestId: generateId() },
      { password, displayName: "Administrator", db: conn.db },
    );
    console.log(`Administrator provisioned successfully: ${res.email} (id=${res.adminId})`);
  } catch (err) {
    console.error("Provisioning failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    conn.close();
  }
}

void main();
