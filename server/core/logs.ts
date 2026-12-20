import fs from "fs";
import path from "path";
import { getAppDataDir, loadSettings } from "./settings";

export interface LogFileEntry {
  filename: string;
  size: number;
  modifiedAt: string;
  content: string;
}

export interface FileIntegrityItem {
  file: string;
  status: "repaired" | "unrepaired" | "detected";
  rawLine: string;
}

export interface DiagnosticReportState {
  updatedAt: string;
  computerName: string;
  windowsVersion: string;
  buildNumber: string;
  architecture: string;
  isAdmin: boolean;
  osRepair?: {
    timestamp: string;
    mode: "scan" | "repair" | "auto";
    outcome: string;
    sfcStatus: string;
    dismStatus: string;
    repairedFiles: FileIntegrityItem[];
    unrepairedFiles: FileIntegrityItem[];
    summary: string;
  };
  diskCheck?: {
    timestamp: string;
    status: string;
    details: string;
  };
  hardware?: {
    timestamp: string;
    cpuName: string;
    ramSummary: string;
    maxCpuTempC?: number | null;
    diskHealthSummary: string;
    stressTestVerdict?: string;
  };
  storage?: {
    timestamp: string;
    driveLetter: string;
    freeBytes: number;
    totalBytes: number;
    topSpaceHogs: Array<{ label: string; path: string; sizeBytes: number }>;
    lastCleanedBytes?: number;
  };
  network?: {
    timestamp: string;
    internetStatus: string;
    ipv4: string;
    gateway: string;
    dns: string;
    diagnosis: string;
  };
  sharing?: {
    timestamp: string;
    status: string;
    networkCategory: string;
  };
  drivers?: {
    timestamp: string;
    totalDrivers: number;
    problemDevices: number;
    availableUpdates?: number;
  };
  activation?: {
    timestamp: string;
    windowsStatus: string;
    officeStatus: string;
  };
  backup?: {
    timestamp: string;
    lastAction: string;
    destination?: string;
  };
  laptopInspection?: {
    timestamp: string;
    batteryHealthPercent: number | null;
    batteryCycles: number | null;
    screenStatus: string;
    keyboardStatus: string;
    keyboardTestedCount: number;
    audioStatus: string;
    cameraStatus: string;
    touchpadStatus: string;
    diskSummary: string;
    notes: string;
  };
}

export function getLogsDir(): string {
  const dir = path.join(getAppDataDir(), "logs");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getReportStatePath(): string {
  return path.join(getAppDataDir(), "diagnostic-report.json");
}

let reportState: DiagnosticReportState | null = null;

export function getDiagnosticReport(): DiagnosticReportState {
  if (!reportState) {
    try {
      const raw = fs.readFileSync(getReportStatePath(), "utf8");
      reportState = JSON.parse(raw) as DiagnosticReportState;
    } catch {
      reportState = {
        updatedAt: new Date().toISOString(),
        computerName: process.env.COMPUTERNAME || "Local PC",
        windowsVersion: "Not scanned yet",
        buildNumber: "",
        architecture: process.arch,
        isAdmin: false,
      };
    }
  }
  return reportState;
}

export function updateDiagnosticReport(patch: Partial<DiagnosticReportState>): DiagnosticReportState {
  const current = getDiagnosticReport();
  reportState = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  try {
    fs.writeFileSync(getReportStatePath(), JSON.stringify(reportState, null, 2), "utf8");
  } catch (err) {
    console.error("Failed to save diagnostic report state:", err);
  }
  return reportState;
}

export function writeLogFile(filename: string, content: string): void {
  try {
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
    fs.appendFileSync(path.join(getLogsDir(), safeName), content + "\n", "utf8");
  } catch (err) {
    console.error("Log write error:", err);
  }
}

export function pruneOldLogs(): number {
  const settings = loadSettings();
  const retentionMs = settings.logRetentionDays * 24 * 60 * 60 * 1000;
  const cutoff = Date.now() - retentionMs;
  let removed = 0;
  try {
    const dir = getLogsDir();
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".log"));
    for (const file of files) {
      const fullPath = path.join(dir, file);
      const stat = fs.statSync(fullPath);
      if (stat.mtimeMs < cutoff) {
        fs.unlinkSync(fullPath);
        removed++;
      }
    }
  } catch (err) {
    console.error("Log prune error:", err);
  }
  return removed;
}

export function listLogFiles(): LogFileEntry[] {
  const dir = getLogsDir();
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".log"))
    .map((filename) => {
      const fullPath = path.join(dir, filename);
      const stat = fs.statSync(fullPath);
      // Guard against huge logs crashing the browser
      const maxRead = 512 * 1024;
      let content = "";
      if (stat.size <= maxRead) {
        content = fs.readFileSync(fullPath, "utf8");
      } else {
        const fd = fs.openSync(fullPath, "r");
        try {
          const buf = Buffer.alloc(maxRead);
          fs.readSync(fd, buf, 0, maxRead, stat.size - maxRead);
          content = "... (truncated earlier log lines) ...\n" + buf.toString("utf8");
        } finally {
          fs.closeSync(fd);
        }
      }
      return {
        filename,
        size: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        content,
      };
    })
    .sort((a, b) => +new Date(b.modifiedAt) - +new Date(a.modifiedAt));
}
