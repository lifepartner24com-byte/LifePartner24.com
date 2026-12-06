import readline from "node:readline";
import { ADMIN_EMAIL } from "@/server/config/admin";
import { emergencyResetAdminPassword } from "@/server/dal";
import { getDbConnection } from "@/server/db/client";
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
    console.log(`EMERGENCY SERVER-SIDE ADMIN RECOVERY for ${ADMIN_EMAIL}`);
    const password =
      process.env.ADMIN_RECOVERY_PASSWORD ??
      (await promptHidden("Enter new administrator password (min 12 chars): "));
    if (!process.env.ADMIN_RECOVERY_PASSWORD) {
      const confirm = await promptHidden("Confirm new administrator password: ");
      if (password !== confirm) {
        console.error("Error: Passwords do not match.");
        process.exitCode = 1;
        return;
      }
    }

    const res = await emergencyResetAdminPassword(
      { kind: "system", job: "admin-emergency-recovery", requestId: generateId() },
      { newPassword: password, db: conn.db },
    );
    console.log(
      `Administrator password rotated and all active admin sessions revoked (id=${res.adminId}).`,
    );
  } catch (err) {
    console.error("Emergency recovery failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    conn.close();
  }
}

void main();
