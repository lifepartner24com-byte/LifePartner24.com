import { execFile } from "node:child_process";
import fs from "node:fs";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type AvScanStatus = "clean" | "infected" | "error";

export interface AvScanResult {
  status: AvScanStatus;
  engine: string;
  detail?: string;
}

export interface AvScanner {
  readonly engineName: string;
  scanFile(filePath: string): Promise<AvScanResult>;
}

const DEFAULT_DEFENDER_PATH =
  "C:\\Program Files\\Windows Defender\\MpCmdRun.exe";

/**
 * Default Windows Defender CLI scanner (TRD §8).
 * Exit code 0 = clean; exit code 2 = threat found; any other error -> "error".
 */
export class DefenderAvScanner implements AvScanner {
  readonly engineName = "windows_defender_cli";
  private readonly exePath: string;

  constructor(exePath = DEFAULT_DEFENDER_PATH) {
    this.exePath = exePath;
  }

  async scanFile(filePath: string): Promise<AvScanResult> {
    if (!fs.existsSync(this.exePath)) {
      return {
        status: "error",
        engine: this.engineName,
        detail: "MpCmdRun.exe not found",
      };
    }

    try {
      await execFileAsync(
        this.exePath,
        ["-Scan", "-ScanType", "3", "-File", filePath, "-DisableRemediation"],
        { timeout: 30_000, windowsHide: true },
      );
      return { status: "clean", engine: this.engineName };
    } catch (err) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? (err as { code?: unknown }).code
          : undefined;
      if (code === 2) {
        return {
          status: "infected",
          engine: this.engineName,
          detail: "Threat detected by Windows Defender",
        };
      }
      return {
        status: "error",
        engine: this.engineName,
        detail: "AV scanner invocation failed",
      };
    }
  }
}

/**
 * Deterministic test/dev scanner detecting the standard EICAR test signature.
 */
export class EicarAwareStubAvScanner implements AvScanner {
  readonly engineName = "eicar_aware_stub";

  async scanFile(filePath: string): Promise<AvScanResult> {
    const content = fs.readFileSync(filePath, "latin1");
    if (content.includes("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*")) {
      return {
        status: "infected",
        engine: this.engineName,
        detail: "EICAR test signature detected",
      };
    }
    return { status: "clean", engine: this.engineName };
  }
}

export function getDefaultAvScanner(): AvScanner {
  if (process.env.NODE_ENV === "production") {
    return new DefenderAvScanner();
  }
  return fs.existsSync(DEFAULT_DEFENDER_PATH)
    ? new DefenderAvScanner()
    : new EicarAwareStubAvScanner();
}
