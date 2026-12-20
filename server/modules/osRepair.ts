import fs from "fs";
import path from "path";
import type { Express } from "express";
import {
  attachOperationStream,
  cancelOperation,
  decodePowerShellRows,
  decodePowerShellValues,
  runFileBuffer,
  runPowerShell,
} from "../core/exec";
import {
  FileIntegrityItem,
  updateDiagnosticReport,
  writeLogFile,
} from "../core/logs";
import {
  findMpCmdRunPath,
  getWindowsGeneration,
  isAdmin,
  supportsChkdskOnlineScan,
  supportsOnlineDismRepair,
  windowsRoot,
} from "../core/os";

export type CommandSpec = {
  exe: string;
  args: string[];
  admin: boolean;
  stdinData?: string;
};

export const COMMANDS: Record<string, CommandSpec> = {
  "sfc /verifyonly": { exe: "sfc.exe", args: ["/verifyonly"], admin: true },
  "sfc /scannow": { exe: "sfc.exe", args: ["/scannow"], admin: true },
  "dism /online /cleanup-image /checkhealth": {
    exe: "dism.exe",
    args: ["/Online", "/Cleanup-Image", "/CheckHealth"],
    admin: true,
  },
  "dism /online /cleanup-image /scanhealth": {
    exe: "dism.exe",
    args: ["/Online", "/Cleanup-Image", "/ScanHealth"],
    admin: true,
  },
  "dism /online /cleanup-image /restorehealth": {
    exe: "dism.exe",
    args: ["/Online", "/Cleanup-Image", "/RestoreHealth"],
    admin: true,
  },
  "dism /online /cleanup-image /analyzecomponentstore": {
    exe: "dism.exe",
    args: ["/Online", "/Cleanup-Image", "/AnalyzeComponentStore"],
    admin: true,
  },
  "dism /online /cleanup-image /startcomponentcleanup": {
    exe: "dism.exe",
    args: ["/Online", "/Cleanup-Image", "/StartComponentCleanup"],
    admin: true,
  },
  "chkdsk c: /scan": { exe: "chkdsk.exe", args: ["C:", "/scan"], admin: true },
  "chkdsk c: /f": { exe: "chkdsk.exe", args: ["C:", "/f"], admin: true, stdinData: "Y\r\n" },
  "ipconfig /flushdns": { exe: "ipconfig.exe", args: ["/flushdns"], admin: false },
  "ipconfig /release": { exe: "ipconfig.exe", args: ["/release"], admin: false },
  "ipconfig /renew": { exe: "ipconfig.exe", args: ["/renew"], admin: false },
  "netsh winsock reset": { exe: "netsh.exe", args: ["winsock", "reset"], admin: true },
  "netsh int ip reset": { exe: "netsh.exe", args: ["int", "ip", "reset"], admin: true },
  systeminfo: { exe: "systeminfo.exe", args: [], admin: false },
  driverquery: { exe: "driverquery.exe", args: [], admin: false },
  "netstat -an": { exe: "netstat.exe", args: ["-an"], admin: false },
  tasklist: { exe: "tasklist.exe", args: [], admin: false },
  "ping 8.8.8.8": { exe: "ping.exe", args: ["8.8.8.8"], admin: false },
  "ping 127.0.0.1": { exe: "ping.exe", args: ["127.0.0.1"], admin: false },
};

// Case-insensitive map for Windows services (fixes the BITS lowercase bug!)
const SERVICE_ALLOWLIST_MAP = new Map<string, { canonical: string; startOnly: boolean }>([
  ["wuauserv", { canonical: "wuauserv", startOnly: false }],
  ["bits", { canonical: "BITS", startOnly: false }],
  ["windefend", { canonical: "WinDefend", startOnly: true }],
  ["rpcss", { canonical: "RpcSs", startOnly: true }],
  ["msiserver", { canonical: "msiserver", startOnly: false }],
  ["dhcp", { canonical: "Dhcp", startOnly: true }],
  ["dnscache", { canonical: "Dnscache", startOnly: true }],
  ["cryptsvc", { canonical: "CryptSvc", startOnly: false }],
  ["spooler", { canonical: "Spooler", startOnly: false }],
  ["lanmanserver", { canonical: "LanmanServer", startOnly: false }],
  ["lanmanworkstation", { canonical: "LanmanWorkstation", startOnly: false }],
  ["fdrespub", { canonical: "FDResPub", startOnly: false }],
]);

function extractFileFromCbsLine(line: string): string {
  // Common CBS.log formats:
  // Cannot repair member file [l:18]'foo.dll' of ...
  // Repairing corrupted file \??\C:\Windows\System32\foo.dll from store
  const pathMatch = line.match(/(\\\?\?\\)?([A-Za-z]:\\[^\s"',;]+)/);
  if (pathMatch) return pathMatch[2];
  const quoted = line.match(/\[l:\d+(?:\{\d+\})?\]"([^"]+)"|\[l:\d+(?:\{\d+\})?\]'([^']+)'/);
  if (quoted) return quoted[1] || quoted[2];
  const generic = line.match(/file\s+([^\s,;]+)/i);
  return generic ? generic[1] : line.slice(0, 120);
}

function readRelevantLogLines(
  logPath: string,
  pattern: RegExp,
  limit = 200,
  sinceTime?: number
): { available: boolean; entries: string[] } {
  if (!fs.existsSync(logPath)) return { available: false, entries: [] };
  let fd: number | null = null;
  try {
    fd = fs.openSync(logPath, "r");
    const size = fs.fstatSync(fd).size;
    const length = Math.min(size, 8 * 1024 * 1024);
    const buffer = Buffer.alloc(length);
    fs.readSync(fd, buffer, 0, length, Math.max(0, size - length));
    const lines = buffer.toString("utf8").split(/\r?\n/);
    const entries = lines
      .filter((line) => {
        if (!pattern.test(line)) return false;
        if (sinceTime !== undefined) {
          const stamp = line.match(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})/);
          if (!stamp) return false;
          // Allow 30 seconds tolerance for client/server clock skew
          const loggedAt = new Date(stamp[1].replace(" ", "T")).getTime();
          if (Number.isFinite(loggedAt) && loggedAt < sinceTime - 30000) return false;
        }
        return true;
      })
      .slice(-limit);
    return { available: true, entries };
  } catch {
    return { available: false, entries: [] };
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
  }
}

export function registerOsRepairRoutes(app: Express): void {
  // SSE stream endpoint for live command output
  app.get("/api/execute/stream/:operationId", (req, res) => {
    const operationId = String(req.params.operationId || "");
    if (!/^[a-zA-Z0-9_-]{8,100}$/.test(operationId)) {
      return res.status(400).json({ success: false, error: "Invalid operation ID." });
    }
    attachOperationStream(operationId, res);
  });

  app.post("/api/execute/cancel", async (req, res) => {
    const operationId = typeof req.body?.operationId === "string" ? req.body.operationId : "";
    if (!/^[a-zA-Z0-9_-]{8,100}$/.test(operationId)) {
      return res.status(400).json({ success: false, stopped: false, error: "A valid operation ID is required." });
    }
    const result = await cancelOperation(operationId);
    res.json({ success: true, stopped: result.stopped, message: result.message });
  });

  app.post("/api/execute", async (req, res) => {
    const command = typeof req.body?.command === "string" ? req.body.command.trim() : "";
    const source = typeof req.body?.customSource === "string" ? req.body.customSource.trim() : "";
    const confirmSchedule = req.body?.confirmSchedule === true;
    const key = command.toLowerCase().replace(/\s+/g, " ");
    if (!command) return res.status(400).json({ success: false, error: "Command is required." });

    const spec = COMMANDS[key];
    if (!spec) return res.status(403).json({ success: false, error: "Command is not in the strict whitelist." });

    let args = [...spec.args];
    if (key === "dism /online /cleanup-image /restorehealth" && source) {
      if (/[&|<>^"\x60\r\n]/.test(source) || source.length > 260) {
        return res.status(400).json({ success: false, error: "Invalid DISM source path." });
      }
      const isWimSource = /^(wim|esd):[a-zA-Z]:\\/i.test(source);
      if (!path.win32.isAbsolute(source) && !isWimSource) {
        return res.status(400).json({ success: false, error: "DISM source must be an absolute Windows path." });
      }
      let normalizedSource = source;
      if (!/^(wim|esd):/i.test(source) && /\.(wim|esd)$/i.test(source)) {
        const sourceType = /\.esd$/i.test(source) ? "esd" : "wim";
        normalizedSource = `${sourceType}:${source}:1`;
      }
      args = [...spec.args, "/Source:" + normalizedSource, "/LimitAccess"];
    }

    if (!supportsOnlineDismRepair() && process.platform === "win32" && key.startsWith("dism /online /cleanup-image")) {
      return res.status(400).json({
        success: false,
        error: "DISM online /Cleanup-Image repair options require Windows 8, 10, or 11. On Windows 7 use SFC and CBS diagnostics.",
      });
    }
    if (!supportsChkdskOnlineScan() && process.platform === "win32" && key === "chkdsk c: /scan") {
      return res.status(400).json({
        success: false,
        error: "chkdsk /scan requires Windows 8, 10, or 11. On Windows 7 use chkdsk C: /f (scheduled at reboot).",
      });
    }
    if (spec.admin && !(await isAdmin())) {
      return res.status(403).json({ success: false, error: "Administrator privileges are required." });
    }

    const rawOperationId = req.body?.operationId;
    if (rawOperationId !== undefined && (typeof rawOperationId !== "string" || !/^[a-zA-Z0-9_-]{8,100}$/.test(rawOperationId))) {
      return res.status(400).json({ success: false, error: "Invalid command operation ID." });
    }
    const operationId = typeof rawOperationId === "string" ? rawOperationId : undefined;
    const stdinData = key === "chkdsk c: /f" ? (confirmSchedule ? "Y\r\n" : "N\r\n") : spec.stdinData;

    try {
      const r = await runFileBuffer(spec.exe, args, {
        operationId,
        stdinData,
      });
      const ok = r.exitCode === 0 && !r.cancelled;
      writeLogFile(
        new Date().toISOString().slice(0, 10) + "_cmd_execution.log",
        `COMMAND: ${command}\nEXIT: ${r.exitCode}\nCANCELLED: ${Boolean(r.cancelled)}\n${r.stdout}\n${r.stderr}`
      );
      if (key.startsWith("chkdsk")) {
        updateDiagnosticReport({
          diskCheck: {
            timestamp: new Date().toISOString(),
            status: ok ? "Completed" : r.cancelled ? "Cancelled" : `Exit code ${r.exitCode}`,
            details: (r.stdout || r.stderr).slice(0, 600),
          },
        });
      }
      res.status(ok ? 200 : 500).json({
        success: ok,
        command,
        exitCode: r.exitCode,
        cancelled: Boolean(r.cancelled),
        stdout: r.stdout,
        stderr: r.stderr,
        error: ok ? undefined : r.stderr || r.stdout || `Exited with code ${r.exitCode}`,
        timestamp: new Date().toISOString(),
        status: ok ? "SUCCESS" : "FAILED",
      });
    } catch (e: any) {
      const code = typeof e?.code === "number" ? e.code : 1;
      const err = e?.stderr || e?.message || String(e);
      writeLogFile(
        new Date().toISOString().slice(0, 10) + "_cmd_execution.log",
        `COMMAND: ${command}\nEXIT: ${code}\n${e?.stdout || ""}\n${err}`
      );
      res.status(500).json({
        success: false,
        command,
        exitCode: code,
        stdout: e?.stdout || "",
        stderr: err,
        error: err,
      });
    }
  });

  app.get("/api/system/integrity/details", (req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({
        success: false,
        error: "Windows servicing logs are available only on a Windows host.",
      });
    }
    const cbsPath = path.win32.join(windowsRoot(), "Logs", "CBS", "CBS.log");
    const dismPath = path.win32.join(windowsRoot(), "Logs", "DISM", "dism.log");
    const rawSince = typeof req.query.since === "string" ? req.query.since : "";
    const parsedSince = rawSince ? Date.parse(rawSince) : NaN;
    const sinceTime = Number.isFinite(parsedSince) ? parsedSince : undefined;

    const cbs = readRelevantLogLines(
      cbsPath,
      /\[SR\].*(?:cannot repair member file|repairing corrupted file|repair complete|verification 100% complete|verification complete|found corrupt files|integrity violation|hashes for file member.*do not match|could not reproject corrupted file)|cannot repair member file|failed to repair/i,
      200,
      sinceTime
    );
    const dism = readRelevantLogLines(
      dismPath,
      /0x800f081f|0x800f0906|0x800f0831|0x800f0907|source files could not be found|restorehealth|repair failed|corrupt|corruption/i,
      120,
      sinceTime
    );

    const repairedMap = new Map<string, FileIntegrityItem>();
    const unrepairedMap = new Map<string, FileIntegrityItem>();
    const detectedMap = new Map<string, FileIntegrityItem>();

    for (const line of cbs.entries) {
      const file = extractFileFromCbsLine(line);
      if (/cannot repair member file|could not reproject corrupted file|failed to repair/i.test(line)) {
        unrepairedMap.set(file.toLowerCase(), { file, status: "unrepaired", rawLine: line });
      } else if (/repairing corrupted file/i.test(line)) {
        repairedMap.set(file.toLowerCase(), { file, status: "repaired", rawLine: line });
      } else if (/hashes for file member.*do not match|integrity violation/i.test(line)) {
        detectedMap.set(file.toLowerCase(), { file, status: "detected", rawLine: line });
      }
    }

    // If a file was later reported as unrepaired, remove from repairedMap
    for (const key of unrepairedMap.keys()) {
      repairedMap.delete(key);
    }

    const fileIssues = cbs.entries.filter((line) =>
      /cannot repair member file|repairing corrupted file|failed to repair|could not reproject corrupted file|hashes for file member.*do not match/i.test(
        line
      )
    );

    res.json({
      success: true,
      data: {
        windowsGeneration: getWindowsGeneration(),
        cbs: { path: cbsPath, available: cbs.available, entries: cbs.entries },
        dism: { path: dismPath, available: dism.available, entries: dism.entries },
        fileIssues,
        repairedFiles: Array.from(repairedMap.values()),
        unrepairedFiles: Array.from(unrepairedMap.values()),
        detectedFiles: Array.from(detectedMap.values()),
      },
    });
  });

  // Record OS repair summary into the real aggregated diagnostic report
  app.post("/api/system/integrity/record", (req, res) => {
    const body = req.body || {};
    updateDiagnosticReport({
      osRepair: {
        timestamp: new Date().toISOString(),
        mode: body.mode === "repair" || body.mode === "auto" ? body.mode : "scan",
        outcome: String(body.outcome || "unknown"),
        sfcStatus: String(body.sfcStatus || "Not run"),
        dismStatus: String(body.dismStatus || "Not run"),
        repairedFiles: Array.isArray(body.repairedFiles) ? body.repairedFiles.slice(0, 100) : [],
        unrepairedFiles: Array.isArray(body.unrepairedFiles) ? body.unrepairedFiles.slice(0, 100) : [],
        summary: String(body.summary || ""),
      },
    });
    res.json({ success: true });
  });

  app.get("/api/services", async (_req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Windows service information requires a Windows host." });
    }
    try {
      const names = Array.from(SERVICE_ALLOWLIST_MAP.values())
        .map((v) => "'" + v.canonical + "'")
        .join(",");
      const ps =
        "$names=@(" +
        names +
        ");$items=Get-WmiObject -Class Win32_Service|Where-Object{$names -contains $_.Name}|Select-Object Name,DisplayName,State,StartMode,Description;foreach($s in $items){$values=@($s.Name,$s.DisplayName,$s.State,$s.StartMode,$s.Description);$parts=@();foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};$parts += [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))};[Console]::Out.WriteLine(($parts -join '|'))}";
      const rows = decodePowerShellRows((await runPowerShell(ps, 30000)).stdout, 5);
      res.json({
        success: true,
        services: rows.map((s) => {
          const meta = SERVICE_ALLOWLIST_MAP.get(s[0].toLowerCase());
          return {
            id: s[0],
            name: s[0],
            displayName: s[1] || s[0],
            status: s[2] === "Running" ? "Running" : "Stopped",
            startupType: s[3] === "Auto" ? "Automatic" : s[3] === "Disabled" ? "Disabled" : "Manual",
            description: s[4] || "",
            isCritical: Boolean(meta && meta.startOnly),
          };
        }),
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  app.post("/api/services/action", async (req, res) => {
    const rawName = String(req.body?.name || "").trim();
    const action = String(req.body?.action || "");
    const meta = SERVICE_ALLOWLIST_MAP.get(rawName.toLowerCase());
    if (!meta || !["Start", "Stop", "Restart"].includes(action)) {
      return res.status(400).json({ success: false, error: "Invalid service or action." });
    }
    if (meta.startOnly && action !== "Start") {
      return res.status(403).json({
        success: false,
        error: "This is a protected Windows service. Only Start is permitted.",
      });
    }
    if (!(await isAdmin())) {
      return res.status(403).json({ success: false, error: "Administrator privileges are required." });
    }
    try {
      const name = meta.canonical;
      const ps =
        action === "Start"
          ? `Start-Service -Name '${name}' -ErrorAction Stop`
          : action === "Stop"
            ? `Stop-Service -Name '${name}' -Force -ErrorAction Stop`
            : `Restart-Service -Name '${name}' -Force -ErrorAction Stop`;
      await runPowerShell(ps, 120000);
      const s = (await runPowerShell(`(Get-Service -Name '${name}').Status`, 15000)).stdout.trim();
      res.json({ success: true, name, action, status: s === "Running" ? "Running" : "Stopped" });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  app.get("/api/security/defender", async (_req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Windows Defender status requires a Windows host." });
    }
    try {
      const ps =
        "$m=$null;if(Get-Command Get-MpComputerStatus -ErrorAction SilentlyContinue){$m=Get-MpComputerStatus -ErrorAction SilentlyContinue};$rt=$false;$av=$false;$sig='Unavailable';$updated='Unavailable';$age='Unavailable';if($m){$rt=$m.RealTimeProtectionEnabled;$av=$m.AntivirusEnabled;if($m.AMProductVersion){$sig=$m.AMProductVersion};if($m.AntivirusSignatureLastUpdated){$updated=$m.AntivirusSignatureLastUpdated.ToString('o')};if($m.QuickScanAge -ne $null){$age=$m.QuickScanAge}};$values=@($rt,$av,$sig,$updated,$age);foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};[Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value)))}";
      const values = decodePowerShellValues((await runPowerShell(ps, 25000)).stdout, 5);
      const age = values[4];
      res.json({
        success: true,
        data: {
          realTimeProtection: values[0].toLowerCase() === "true",
          antivirusEnabled: values[1].toLowerCase() === "true",
          signatureVersion: values[2] || "Unavailable",
          lastUpdate: values[3] || "Unavailable",
          lastScanResult: age === "0" ? "Recent" : age === "Unavailable" ? "Unavailable" : `${age} days ago`,
        },
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  app.post("/api/security/quick-scan", async (req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Microsoft Defender scan requires a Windows host." });
    }
    if (!(await isAdmin())) {
      return res.status(403).json({ success: false, error: "Administrator privileges are required." });
    }
    const exe = findMpCmdRunPath();
    if (!exe) {
      return res.status(404).json({
        success: false,
        error: "MpCmdRun.exe (Microsoft Defender) was not found on this Windows installation.",
      });
    }
    const operationId = typeof req.body?.operationId === "string" ? req.body.operationId : undefined;
    try {
      const r = await runFileBuffer(exe, ["-Scan", "-ScanType", "1"], { operationId });
      res.status(r.exitCode === 0 ? 200 : 500).json({
        success: r.exitCode === 0,
        stdout: r.stdout,
        stderr: r.stderr,
        exitCode: r.exitCode,
      });
    } catch (e: any) {
      res.status(500).json({
        success: false,
        stdout: e?.stdout || "",
        stderr: e?.stderr || e?.message || String(e),
        exitCode: typeof e?.code === "number" ? e.code : 1,
      });
    }
  });
}
