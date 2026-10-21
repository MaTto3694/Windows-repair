import express, { Request, Response } from "express";
import path from "path";
import fs from "fs";
import os from "os";
import { execFile } from "child_process";
import type { ChildProcess } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);
const activeCancellableCommands = new Map<string, ChildProcess>();
const cancelledOperationIds = new Set<string>();

async function runCancellableFile(
  exe: string,
  args: string[],
  operationId: string,
  timeout = 1800000
): Promise<{ stdout: string; stderr: string }> {
  if (process.platform !== "win32") throw new Error("This operation requires a Windows server.");
  if (cancelledOperationIds.has(operationId)) throw new Error("Operation cancelled by user.");
  if (activeCancellableCommands.has(operationId)) throw new Error("This scan already has a command running.");

  return new Promise((resolve, reject) => {
    let child: ChildProcess;
    child = execFile(exe, args, { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (activeCancellableCommands.get(operationId) === child) activeCancellableCommands.delete(operationId);
      if (error) {
        const commandError = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string };
        commandError.stdout = String(stdout || "");
        commandError.stderr = String(stderr || "");
        reject(commandError);
      } else {
        resolve({ stdout: String(stdout || ""), stderr: String(stderr || "") });
      }
    });
    activeCancellableCommands.set(operationId, child);
  });
}
const app = express();
const PORT = Number(process.env.TRUSTKEY_PORT || 3000);
app.use(express.json({ limit: "1mb" }));

// This repair API controls privileged local Windows operations. Restrict it to
// the local UI and reject unexpected Host/Origin values (including DNS rebinding).
const allowedLocalHosts = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const allowedLocalOrigins = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);
app.use("/api", (req, res, next) => {
  const host = (req.get("host") || "").toLowerCase();
  if (!allowedLocalHosts.has(host)) {
    return res.status(403).json({ success: false, error: "Requests must target the local repair UI." });
  }

  const origin = req.get("origin");
  if (origin && !allowedLocalOrigins.has(origin)) {
    return res.status(403).json({ success: false, error: "Cross-origin API requests are not allowed." });
  }

  const referer = req.get("referer");
  if (!origin && referer) {
    try {
      if (!allowedLocalOrigins.has(new URL(referer).origin)) {
        return res.status(403).json({ success: false, error: "Cross-origin API requests are not allowed." });
      }
    } catch {
      return res.status(403).json({ success: false, error: "Invalid request referrer." });
    }
  }

  next();
});

const LOGS_DIR = path.join(process.env.TRUSTKEY_APP_DATA || process.cwd(), "logs");
if (!fs.existsSync(LOGS_DIR)) fs.mkdirSync(LOGS_DIR, { recursive: true });

type CommandSpec = { exe: string; args: string[]; admin: boolean };
const COMMANDS: Record<string, CommandSpec> = {
  "sfc /verifyonly": { exe: "sfc.exe", args: ["/verifyonly"], admin: true },
  "sfc /scannow": { exe: "sfc.exe", args: ["/scannow"], admin: true },
  "dism /online /cleanup-image /checkhealth": { exe: "dism.exe", args: ["/Online","/Cleanup-Image","/CheckHealth"], admin: true },
  "dism /online /cleanup-image /scanhealth": { exe: "dism.exe", args: ["/Online","/Cleanup-Image","/ScanHealth"], admin: true },
  "dism /online /cleanup-image /restorehealth": { exe: "dism.exe", args: ["/Online","/Cleanup-Image","/RestoreHealth"], admin: true },
  "dism /online /cleanup-image /analyzecomponentstore": { exe: "dism.exe", args: ["/Online","/Cleanup-Image","/AnalyzeComponentStore"], admin: true },
  "dism /online /cleanup-image /startcomponentcleanup": { exe: "dism.exe", args: ["/Online","/Cleanup-Image","/StartComponentCleanup"], admin: true },
  "chkdsk c: /scan": { exe: "chkdsk.exe", args: ["C:","/scan"], admin: true },
  "chkdsk c: /f": { exe: "chkdsk.exe", args: ["C:","/f"], admin: true },
  "ipconfig /flushdns": { exe: "ipconfig.exe", args: ["/flushdns"], admin: true },
  "ipconfig /release": { exe: "ipconfig.exe", args: ["/release"], admin: true },
  "ipconfig /renew": { exe: "ipconfig.exe", args: ["/renew"], admin: true },
  "netsh winsock reset": { exe: "netsh.exe", args: ["winsock","reset"], admin: true },
  "netsh int ip reset": { exe: "netsh.exe", args: ["int","ip","reset"], admin: true },
  "systeminfo": { exe: "systeminfo.exe", args: [], admin: false },
  "driverquery": { exe: "driverquery.exe", args: [], admin: false },
  "netstat -an": { exe: "netstat.exe", args: ["-an"], admin: false },
  "tasklist": { exe: "tasklist.exe", args: [], admin: false },
  "ping 8.8.8.8": { exe: "ping.exe", args: ["8.8.8.8"], admin: false },
  "ping 127.0.0.1": { exe: "ping.exe", args: ["127.0.0.1"], admin: false }
};
const SERVICE_ALLOWLIST = new Set(["wuauserv","bits","WinDefend","RpcSs","msiserver","Dhcp","Dnscache"]);
// Core networking and security services must not be stopped or restarted from this tool.
const SERVICE_START_ONLY = new Set(["WinDefend","RpcSs","Dhcp","Dnscache"]);

function writeLogFile(filename: string, content: string) {
  try { fs.appendFileSync(path.join(LOGS_DIR, filename), content + "\n", "utf8"); } catch (e) { console.error(e); }
}
async function runFile(exe: string, args: string[], timeout = 600000) {
  if (process.platform !== "win32") throw new Error("This operation requires a Windows server.");
  return execFileAsync(exe, args, { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 });
}
async function runPowerShell(script: string, timeout = 60000) {
  // EncodedCommand avoids Windows command-line quoting problems with multiline PowerShell,
  // apostrophes, Unicode and long scripts. PowerShell expects UTF-16LE before Base64.
  const encodedCommand = Buffer.from(script, "utf16le").toString("base64");
  return runFile("powershell.exe", ["-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-EncodedCommand",encodedCommand], timeout);
}
async function isAdmin() {
  if (process.platform !== "win32") return false;
  try {
    const r = await runPowerShell("$p=[Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent();$p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)");
    return r.stdout.trim().toLowerCase() === "true";
  } catch { return false; }
}
function parseJson(s: string) { return s.trim() ? JSON.parse(s) : null; }

function decodePowerShellValue(encoded: string): string {
  const decoded = Buffer.from(encoded.trim(), "base64").toString("utf8");
  return decoded === "__EMPTY__" ? "" : decoded;
}

function decodePowerShellValues(output: string, expectedCount: number): string[] {
  const lines = output.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length < expectedCount) throw new Error("PowerShell returned incomplete diagnostic data.");
  return lines.slice(0, expectedCount).map(decodePowerShellValue);
}

function decodePowerShellRows(output: string, columnCount: number): string[][] {
  return output.split(/\r?\n/).map(line => line.trim()).filter(line => line.includes("|"))
    .map(line => line.split("|")).filter(parts => parts.length === columnCount)
    .map(parts => parts.map(decodePowerShellValue));
}

type StorageActivityType = "created" | "modified" | "deleted" | "renamed" | "space_change" | "monitor_warning";
type StorageActivityRecord = {
  id: string;
  timestamp: string;
  driveLetter: string;
  eventType: StorageActivityType;
  path: string;
  sizeBytes?: number;
  previousSizeBytes?: number;
  deltaBytes?: number;
  message?: string;
};
type StorageWatchedFile = { size: number; modifiedAt: number };
type ActiveStorageMonitor = {
  driveLetter: string;
  startedAt: string;
  watcher: fs.FSWatcher;
  knownFiles: Map<string, StorageWatchedFile>;
  lastSpaceCheck?: string;
  freeBytes?: number;
  totalBytes?: number;
};

const STORAGE_ACTIVITY_FILE = path.join(process.env.TRUSTKEY_APP_DATA || process.cwd(), "storage-activity.json");
const STORAGE_ACTIVITY_LIMIT = 5000;
const activeStorageMonitors = new Map<string, ActiveStorageMonitor>();
let storageActivity: StorageActivityRecord[] = [];
let storageActivitySaveTimer: NodeJS.Timeout | null = null;
let storageSpacePoller: NodeJS.Timeout | null = null;
let storageSpacePollRunning = false;

try {
  const persisted = JSON.parse(fs.readFileSync(STORAGE_ACTIVITY_FILE, "utf8"));
  if (Array.isArray(persisted)) storageActivity = persisted.slice(-STORAGE_ACTIVITY_LIMIT);
} catch { /* First run: no activity history yet. */ }

function persistStorageActivitySoon() {
  if (storageActivitySaveTimer) return;
  storageActivitySaveTimer = setTimeout(() => {
    storageActivitySaveTimer = null;
    try {
      fs.writeFileSync(STORAGE_ACTIVITY_FILE, JSON.stringify(storageActivity.slice(-STORAGE_ACTIVITY_LIMIT), null, 2), "utf8");
    } catch (error) {
      console.error("Could not persist storage activity history:", error);
    }
  }, 300);
}

function recordStorageActivity(entry: Omit<StorageActivityRecord, "id" | "timestamp">) {
  const record: StorageActivityRecord = {
    ...entry,
    id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10),
    timestamp: new Date().toISOString()
  };
  storageActivity.push(record);
  if (storageActivity.length > STORAGE_ACTIVITY_LIMIT) storageActivity = storageActivity.slice(-STORAGE_ACTIVITY_LIMIT);
  persistStorageActivitySoon();
  return record;
}

async function readStorageDriveMetric(driveLetter: string): Promise<{ totalBytes: number; freeBytes: number }> {
  const quotedDrive = psQuoteForStorage(driveLetter);
  const script = "$d=Get-WmiObject -Class Win32_LogicalDisk|Where-Object{$_.DeviceID -eq " + quotedDrive + " -and $_.DriveType -eq 3}|Select-Object -First 1;if(-not $d){throw 'Drive not found or not a fixed local disk.'};$values=@($d.Size,$d.FreeSpace);foreach($value in $values){[Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value)))}";
  const fields = decodePowerShellValues((await runPowerShell(script, 15000)).stdout, 2);
  const totalBytes = Number(fields[0]);
  const freeBytes = Number(fields[1]);
  if (!Number.isFinite(totalBytes) || !Number.isFinite(freeBytes) || totalBytes <= 0 || freeBytes < 0 || freeBytes > totalBytes) {
    throw new Error("Windows returned invalid drive metrics.");
  }
  return { totalBytes, freeBytes };
}

function psQuoteForStorage(value: string) {
  return "'" + value.replace(/'/g, "''") + "'";
}

async function pollWatchedStorageSpace() {
  if (storageSpacePollRunning) return;
  storageSpacePollRunning = true;
  try {
    for (const monitor of activeStorageMonitors.values()) {
      try {
        const metric = await readStorageDriveMetric(monitor.driveLetter);
        const previousFree = monitor.freeBytes;
        monitor.freeBytes = metric.freeBytes;
        monitor.totalBytes = metric.totalBytes;
        monitor.lastSpaceCheck = new Date().toISOString();
        if (typeof previousFree === "number" && previousFree !== metric.freeBytes) {
          const deltaBytes = previousFree - metric.freeBytes;
          recordStorageActivity({
            driveLetter: monitor.driveLetter,
            eventType: "space_change",
            path: "",
            previousSizeBytes: previousFree,
            sizeBytes: metric.freeBytes,
            deltaBytes,
            message: deltaBytes > 0
              ? "Free space decreased by " + deltaBytes + " bytes since the previous check."
              : "Free space increased by " + Math.abs(deltaBytes) + " bytes since the previous check."
          });
        }
      } catch (error) {
        recordStorageActivity({
          driveLetter: monitor.driveLetter,
          eventType: "monitor_warning",
          path: "",
          message: "Drive-space sampling failed: " + String(error)
        });
      }
    }
  } finally {
    storageSpacePollRunning = false;
  }
}

function stopStorageMonitor(driveLetter: string) {
  const key = driveLetter.toUpperCase();
  const monitor = activeStorageMonitors.get(key);
  if (!monitor) return false;
  try { monitor.watcher.close(); } catch {}
  activeStorageMonitors.delete(key);
  if (activeStorageMonitors.size === 0 && storageSpacePoller) {
    clearInterval(storageSpacePoller);
    storageSpacePoller = null;
  }
  recordStorageActivity({
    driveLetter: key,
    eventType: "monitor_warning",
    path: "",
    message: "Storage activity monitoring stopped. Changes while monitoring was off are not captured by this watcher."
  });
  return true;
}

function windowsRoot(): string {
  return process.env.SystemRoot || process.env.windir || "C:\\Windows";
}

function cscriptPath(): string {
  return path.win32.join(windowsRoot(), "System32", "cscript.exe");
}

type ActivationState = "activated" | "expiring" | "not_activated" | "mixed" | "unknown" | "unavailable";
type ActivationDetails = { available: boolean; status: ActivationState; message: string; output: string };

function classifyWindowsActivation(output: string): ActivationState {
  const text = output.toLowerCase();
  if (/activation will expire|will expire on|expires on|activated until/.test(text)) return "expiring";
  if (/permanently activated|license status:\s*licensed/.test(text)) return "activated";
  if (/not activated|not licensed|unlicensed|notification|grace period expired|license status:\s*(notification|unlicensed)/.test(text)) return "not_activated";
  return "unknown";
}

function windowsActivationMessage(status: ActivationState): string {
  if (status === "activated") return "Windows reports that it is activated.";
  if (status === "expiring") return "Windows reports a time-limited activation. Review the output for expiry details.";
  if (status === "not_activated") return "Windows does not report an active license. Use a valid license for this Windows edition.";
  return "Windows returned diagnostic output, but its activation state could not be classified reliably. Review the output.";
}

async function readWindowsActivationStatus(): Promise<ActivationDetails> {
  if (!fs.existsSync(cscriptPath())) return { available: false, status: "unavailable", message: "Windows Script Host was not found.", output: "" };
  const slmgrPath = path.win32.join(windowsRoot(), "System32", "slmgr.vbs");
  if (!fs.existsSync(slmgrPath)) return { available: false, status: "unavailable", message: "The Windows licensing script slmgr.vbs was not found.", output: "" };
  try {
    const result = await runFile(cscriptPath(), ["//nologo", slmgrPath, "/xpr"], 60000);
    const output = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
    const status = classifyWindowsActivation(output);
    return { available: true, status, message: windowsActivationMessage(status), output };
  } catch (e: any) {
    const output = [e?.stdout, e?.stderr, e?.message].filter(Boolean).join("\n").trim();
    const status = classifyWindowsActivation(output);
    return { available: true, status, message: output || "Could not read Windows activation status.", output };
  }
}

function findOfficeOsppPath(): string | null {
  const roots = [
    process.env.ProgramW6432, process.env.ProgramFiles, process.env["ProgramFiles(x86)"],
    "C:\\Program Files", "C:\\Program Files (x86)"
  ].filter((value): value is string => Boolean(value));
  const candidates: string[] = [];
  for (const root of Array.from(new Set(roots))) {
    for (const version of ["Office16", "Office15", "Office14", "Office12"]) {
      candidates.push(path.win32.join(root, "Microsoft Office", "root", version, "ospp.vbs"));
      candidates.push(path.win32.join(root, "Microsoft Office", version, "ospp.vbs"));
    }
  }
  return candidates.find(candidate => fs.existsSync(candidate)) || null;
}

function classifyOfficeActivation(output: string): ActivationState {
  const states = Array.from(output.matchAll(/LICENSE STATUS:\s*---([A-Z_]+)---/gi)).map(match => match[1].toUpperCase());
  if (states.length) {
    const licensedCount = states.filter(state => state === "LICENSED").length;
    if (licensedCount === states.length) return "activated";
    if (licensedCount > 0) return "mixed";
    return "not_activated";
  }
  const text = output.toLowerCase();
  if (/license status:\s*licensed/.test(text)) return "activated";
  if (/unlicensed|notification|oob_grace|non_genuine_grace/.test(text)) return "not_activated";
  return "unknown";
}

function officeActivationMessage(status: ActivationState): string {
  if (status === "activated") return "Office reports that all listed OSPP licenses are licensed.";
  if (status === "mixed") return "Office reports mixed license states. Review the details for each installed license.";
  if (status === "not_activated") return "Office reports a license state that is not activated. Use a valid license for the installed Office edition.";
  return "Office returned diagnostic output, but its license state could not be classified reliably. Review the output.";
}

async function readOfficeActivationStatus(): Promise<ActivationDetails> {
  const officeScript = findOfficeOsppPath();
  if (!officeScript) return {
    available: false,
    status: "unavailable",
    message: "No ospp.vbs script was found. This check supports Office perpetual/volume installations that include OSPP; Microsoft 365 Apps subscriptions may need activation from an Office app using the licensed account.",
    output: ""
  };
  try {
    const result = await runFile(cscriptPath(), ["//nologo", officeScript, "/dstatusall"], 60000);
    const output = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
    const status = classifyOfficeActivation(output);
    return { available: true, status, message: officeActivationMessage(status), output };
  } catch (e: any) {
    const output = [e?.stdout, e?.stderr, e?.message].filter(Boolean).join("\n").trim();
    const status = classifyOfficeActivation(output);
    return { available: true, status, message: output || "Could not read Office activation status.", output };
  }
}

function psQuote(value: string): string {
  return "'" + value.replace(/'/g, "''") + "'";
}

app.get("/api/storage/drives", async (_req, res) => {
  if (process.platform !== "win32") {
    return res.status(501).json({ success: false, error: "Local drive inventory requires a Windows host." });
  }

  try {
    const ps = "$items=Get-WmiObject -Class Win32_LogicalDisk|Where-Object{$_.DriveType -eq 3};foreach($d in $items){$values=@($d.DeviceID,$d.VolumeName,$d.FileSystem,$d.Size,$d.FreeSpace);$parts=@();foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};$parts += [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))};[Console]::Out.WriteLine(($parts -join '|'))}";
    const rows = decodePowerShellRows((await runPowerShell(ps, 30000)).stdout, 5);
    const drives = rows.map((row) => {
      const totalBytes = Number(row[3]);
      const freeBytes = Number(row[4]);
      if (!/^[A-Z]:$/i.test(row[0]) || !Number.isFinite(totalBytes) || !Number.isFinite(freeBytes) || totalBytes <= 0 || freeBytes < 0 || freeBytes > totalBytes) {
        return null;
      }
      const usedBytes = totalBytes - freeBytes;
      return {
        driveLetter: row[0].toUpperCase(),
        label: row[1] || "Local Disk",
        fileSystem: row[2] || "Unknown",
        totalBytes,
        freeBytes,
        usedBytes,
        usagePercent: Math.round((usedBytes / totalBytes) * 100)
      };
    }).filter((drive) => drive !== null);
    res.json({ success: true, data: { drives } });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
  }
});

app.post("/api/storage/largest-files", async (req, res) => {
  if (process.platform !== "win32") {
    return res.status(501).json({ success: false, error: "Storage analysis requires a Windows host." });
  }

  const rawDrive = typeof req.body?.driveLetter === "string" ? req.body.driveLetter.trim() : "";
  const driveLetter = rawDrive.replace(/:$/, "").toUpperCase();
  if (!/^[A-Z]$/.test(driveLetter)) {
    return res.status(400).json({ success: false, error: "Select a valid local drive letter." });
  }
  // CI uses a short bounded scan to test the real PowerShell parser/output path safely.
  const scanTestMode = process.env.TRUSTKEY_STORAGE_SCAN_TEST_MODE === "1";
  const maxScanDirectories = scanTestMode ? 750 : 8000;
  const maxScanFiles = scanTestMode ? 20000 : 150000;
  const maxScanSeconds = scanTestMode ? 8 : 45;

  try {
    // Read-only inventory. Folder sizes include descendants, so rows overlap and must not be summed.
    const ps = [
      "$drive=" + psQuoteForStorage(driveLetter + ":") + ";",
      "$disk=Get-WmiObject -Class Win32_LogicalDisk|Where-Object{$_.DeviceID -eq $drive -and $_.DriveType -eq 3}|Select-Object -First 1;if(-not $disk){throw 'Selected drive is not a fixed local disk.'};",
      "$root=$drive+[char]92;$stack=New-Object System.Collections.Stack;[void]$stack.Push($root);",
      "$files=New-Object System.Collections.ArrayList;$folderSizes=@{};$dirs=0;$filesSeen=0;$limitReached=$false;$maxDirs=" + maxScanDirectories + ";$maxFiles=" + maxScanFiles + ";$maxSeconds=" + maxScanSeconds + ";$watch=[Diagnostics.Stopwatch]::StartNew();",
      "while($stack.Count -gt 0){if($dirs -ge $maxDirs -or $filesSeen -ge $maxFiles -or $watch.Elapsed.TotalSeconds -ge $maxSeconds){$limitReached=$true;break};",
      "$current=[string]$stack.Pop();$dirs++;$items=@(Get-ChildItem -LiteralPath $current -Force -ErrorAction SilentlyContinue);",
      "foreach($item in $items){if($null -eq $item){continue};if(($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0){continue};",
      "if($item.PSIsContainer){if($item.Name -ne 'System Volume Information' -and $item.Name -ne '$Recycle.Bin'){[void]$stack.Push($item.FullName)}}",
      "else{if($null -eq $item.Length){continue};$filesSeen++;$length=[long]$item.Length;",
      "[void]$files.Add((New-Object PSObject -Property @{Size=$length;FullName=$item.FullName;CreationTime=$item.CreationTime.ToString('o');LastWriteTime=$item.LastWriteTime.ToString('o')}));",
      "$parent=[IO.Path]::GetDirectoryName($item.FullName);while($parent -and $parent.StartsWith($root,[StringComparison]::OrdinalIgnoreCase)){if($folderSizes.ContainsKey($parent)){$folderSizes[$parent]=[long]$folderSizes[$parent]+$length}else{$folderSizes[$parent]=$length};$parent=[IO.Path]::GetDirectoryName($parent)}",
      "};if($filesSeen -ge $maxFiles){$limitReached=$true;break}}};",
      "$watch.Stop();$duration=[math]::Round($watch.Elapsed.TotalSeconds,1);",
      "[Console]::Out.WriteLine(('META|'+$dirs+'|'+$filesSeen+'|'+$limitReached+'|'+$duration));",
      "foreach($entry in ($files|Sort-Object -Property Size -Descending|Select-Object -First 100)){$values=@([string]$entry.Size,$entry.FullName,$entry.CreationTime,$entry.LastWriteTime);$parts=@();foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};$parts += [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))};[Console]::Out.WriteLine(('FILE|'+($parts -join '|')))};",
      "foreach($entry in ($files|Sort-Object -Property CreationTime -Descending|Select-Object -First 50)){$values=@([string]$entry.Size,$entry.FullName,$entry.CreationTime,$entry.LastWriteTime);$parts=@();foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};$parts += [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))};[Console]::Out.WriteLine(('RECENT|'+($parts -join '|')))};",
      "$folders=New-Object System.Collections.ArrayList;foreach($entry in $folderSizes.GetEnumerator()){if($entry.Key -ne $root){[void]$folders.Add((New-Object PSObject -Property @{Size=[long]$entry.Value;FullName=[string]$entry.Key}))}};",
      "foreach($entry in ($folders|Sort-Object -Property Size -Descending)){$values=@([string]$entry.Size,$entry.FullName);$parts=@();foreach($value in $values){$parts += [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))};[Console]::Out.WriteLine(('FOLDER|'+($parts -join '|')))};",
      "$bin=Join-Path $root '$Recycle.Bin';$recycleTotal=0;$recycleTruncated=$false;if(Test-Path -LiteralPath $bin){$sids=@(Get-ChildItem -LiteralPath $bin -Force -ErrorAction SilentlyContinue|Where-Object{$_.PSIsContainer});$allRecycle=New-Object System.Collections.ArrayList;foreach($sid in $sids){$items=@(Get-ChildItem -LiteralPath $sid.FullName -Force -ErrorAction SilentlyContinue|Where-Object{-not $_.PSIsContainer -and $_.Name.StartsWith('$I')});foreach($mi in $items){[void]$allRecycle.Add($mi)}};$allRecycle=@($allRecycle|Sort-Object -Property LastWriteTime -Descending);$recycleTotal=$allRecycle.Count;$recycleTruncated=$recycleTotal -gt 100;$metaFiles=@($allRecycle|Select-Object -First 100);foreach($mi in $metaFiles){try{$bytes=[IO.File]::ReadAllBytes($mi.FullName);if($bytes.Length -lt 24){continue};$size=[BitConverter]::ToInt64($bytes,8);$ticks=[BitConverter]::ToInt64($bytes,16);$original=[Text.Encoding]::Unicode.GetString($bytes,24,$bytes.Length-24).Trim([char]0);$deleted=[DateTime]::FromFileTimeUtc($ticks).ToString('o');$values=@([string]$size,$original,$deleted);$parts=@();foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};$parts += [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))};[Console]::Out.WriteLine(('RECYCLE|'+($parts -join '|')))}catch{}}};[Console]::Out.WriteLine(('RECYCLE_META|'+$recycleTotal+'|'+$recycleTruncated))}"
    ].join("");
    const stdout = (await runPowerShell(ps, 75000)).stdout;
    const lines = stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const metaLine = lines.find((line) => line.startsWith("META|"));
    if (!metaLine) throw new Error("Storage scan returned no summary. Retry the scan or run the app elevated to read more folders.");
    const meta = metaLine.split("|");
    const parseFields = (line: string, prefix: string, count: number): string[] | null => {
      const parts = line.split("|");
      if (parts.length !== count + 1 || parts[0] !== prefix) return null;
      return parts.slice(1).map(decodePowerShellValue);
    };
    const parseFile = (line: string, prefix: string) => {
      const values = parseFields(line, prefix, 4);
      if (!values) return null;
      const sizeBytes = Number(values[0]);
      if (!Number.isFinite(sizeBytes) || sizeBytes < 0) return null;
      return { sizeBytes, path: values[1], createdAt: values[2], lastModified: values[3] };
    };
    const files = lines.filter((line) => line.startsWith("FILE|")).map((line) => parseFile(line, "FILE")).filter((item) => item !== null);
    const recentFiles = lines.filter((line) => line.startsWith("RECENT|")).map((line) => parseFile(line, "RECENT")).filter((item) => item !== null);
    const folders = lines.filter((line) => line.startsWith("FOLDER|")).map((line) => {
      const values = parseFields(line, "FOLDER", 2);
      if (!values) return null;
      const sizeBytes = Number(values[0]);
      return Number.isFinite(sizeBytes) && sizeBytes >= 0 ? { sizeBytes, path: values[1] } : null;
    }).filter((item) => item !== null);
    const recycleBinItems = lines.filter((line) => line.startsWith("RECYCLE|")).map((line) => {
      const values = parseFields(line, "RECYCLE", 3);
      if (!values) return null;
      const sizeBytes = Number(values[0]);
      if (!Number.isFinite(sizeBytes) || sizeBytes < 0) return null;
      return { sizeBytes, path: values[1], name: path.win32.basename(values[1]) || values[1], deletedAt: values[2] };
    }).filter((item) => item !== null);
    const monitor = activeStorageMonitors.get(driveLetter + ":");
    res.json({
      success: true,
      data: {
        driveLetter: driveLetter + ":",
        scannedDirectories: Number(meta[1]) || 0,
        scannedFiles: Number(meta[2]) || 0,
        truncated: meta[3] === "True" || meta[3] === "true",
        durationSeconds: Number(meta[4]) || 0,
        files,
        recentFiles,
        folders,
        recycleBinItems,
        recycleBinCount: Number((lines.find((line) => line.startsWith("RECYCLE_META|")) || "RECYCLE_META|0|false").split("|")[1]) || 0,
        recycleBinTruncated: ((lines.find((line) => line.startsWith("RECYCLE_META|")) || "RECYCLE_META|0|false").split("|")[2] || "").toLowerCase() === "true",
        recycleBinKnownBytes: recycleBinItems.reduce((total, item) => total + item.sizeBytes, 0),
        monitor: monitor ? {
          driveLetter: monitor.driveLetter,
          running: true,
          startedAt: monitor.startedAt,
          lastSpaceCheck: monitor.lastSpaceCheck,
          freeBytes: monitor.freeBytes,
          totalBytes: monitor.totalBytes
        } : { driveLetter: driveLetter + ":", running: false }
      }
    });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
  }
});

app.get("/api/storage/monitor/status", (_req, res) => {
  const monitors = Array.from(activeStorageMonitors.values()).map((monitor) => ({
    driveLetter: monitor.driveLetter,
    running: true,
    startedAt: monitor.startedAt,
    lastSpaceCheck: monitor.lastSpaceCheck,
    freeBytes: monitor.freeBytes,
    totalBytes: monitor.totalBytes
  }));
  res.json({ success: true, data: { monitors } });
});

app.get("/api/storage/activity", (req, res) => {
  const rawDrive = typeof req.query.driveLetter === "string" ? req.query.driveLetter.trim() : "";
  const driveLetter = rawDrive ? rawDrive.replace(/:$/, "").toUpperCase() + ":" : "";
  if (driveLetter && !/^[A-Z]:$/.test(driveLetter)) {
    return res.status(400).json({ success: false, error: "Select a valid drive letter." });
  }
  const limitRaw = Number(req.query.limit || 250);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(1000, Math.floor(limitRaw))) : 250;
  const events = storageActivity.filter((event) => !driveLetter || event.driveLetter === driveLetter).slice(-limit).reverse();
  res.json({ success: true, data: { events, totalRetained: storageActivity.length } });
});

app.post("/api/storage/monitor/start", async (req, res) => {
  if (process.platform !== "win32") {
    return res.status(501).json({ success: false, error: "Storage monitoring requires a Windows host." });
  }
  const rawDrive = typeof req.body?.driveLetter === "string" ? req.body.driveLetter.trim() : "";
  const letter = rawDrive.replace(/:$/, "").toUpperCase();
  if (!/^[A-Z]$/.test(letter)) return res.status(400).json({ success: false, error: "Select a valid drive letter." });
  const driveLetter = letter + ":";
  if (activeStorageMonitors.has(driveLetter)) return res.json({ success: true, message: "Monitoring is already running.", data: { driveLetter, running: true } });

  try {
    const root = driveLetter + "\\";
    const metric = await readStorageDriveMetric(driveLetter);
    const knownFiles = new Map<string, StorageWatchedFile>();
    const watcher = fs.watch(root, { recursive: true }, (eventType, filename) => {
      if (!filename) {
        recordStorageActivity({ driveLetter, eventType: "monitor_warning", path: "", message: "Windows emitted a filesystem event without a filename; a quick rescan is recommended." });
        return;
      }
      const relativePath = filename.toString();
      const fullPath = path.win32.resolve(root, relativePath);
      if (!fullPath.toLowerCase().startsWith(root.toLowerCase())) return;
      setTimeout(() => {
        fs.stat(fullPath, (error, stats) => {
          const key = fullPath.toLowerCase();
          const previous = knownFiles.get(key);
          if (!error && stats.isFile()) {
            const current = { size: stats.size, modifiedAt: stats.mtimeMs };
            knownFiles.set(key, current);
            if (eventType === "change") {
              if (!previous || previous.size !== current.size || previous.modifiedAt !== current.modifiedAt) {
                recordStorageActivity({
                  driveLetter,
                  eventType: "modified",
                  path: fullPath,
                  sizeBytes: current.size,
                  previousSizeBytes: previous?.size,
                  deltaBytes: previous ? current.size - previous.size : undefined,
                  message: previous ? "File changed; size delta is compared with the last observed event, not its original size." : "File changed; previous size was not known when monitoring began."
                });
              }
            } else {
              recordStorageActivity({ driveLetter, eventType: previous ? "modified" : "created", path: fullPath, sizeBytes: current.size, previousSizeBytes: previous?.size, deltaBytes: previous ? current.size - previous.size : undefined });
            }
          } else if (error && eventType === "rename") {
            const previousSize = previous?.size;
            knownFiles.delete(key);
            recordStorageActivity({
              driveLetter,
              eventType: "deleted",
              path: fullPath,
              sizeBytes: previousSize,
              message: previousSize === undefined ? "A file disappeared or was renamed. Exact deleted size was not known to the watcher." : "A monitored path disappeared or was renamed."
            });
          }
        });
      }, 200);
    });
    const monitor: ActiveStorageMonitor = {
      driveLetter,
      startedAt: new Date().toISOString(),
      watcher,
      knownFiles,
      freeBytes: metric.freeBytes,
      totalBytes: metric.totalBytes,
      lastSpaceCheck: new Date().toISOString()
    };
    watcher.on("error", (error) => {
      recordStorageActivity({ driveLetter, eventType: "monitor_warning", path: "", message: "Filesystem watcher error: " + error.message + ". Monitoring may need to be restarted." });
      stopStorageMonitor(driveLetter);
    });
    activeStorageMonitors.set(driveLetter, monitor);
    recordStorageActivity({ driveLetter, eventType: "monitor_warning", path: "", message: "Storage monitoring started. The log only covers changes observed after this time; filesystem events can be dropped during heavy activity." });
    if (!storageSpacePoller) storageSpacePoller = setInterval(() => { void pollWatchedStorageSpace(); }, 60000);
    res.json({ success: true, message: "Storage activity monitoring started.", data: { driveLetter, running: true, startedAt: monitor.startedAt } });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e?.message || String(e) });
  }
});

app.post("/api/storage/monitor/stop", (req, res) => {
  const rawDrive = typeof req.body?.driveLetter === "string" ? req.body.driveLetter.trim() : "";
  const letter = rawDrive.replace(/:$/, "").toUpperCase();
  if (!/^[A-Z]$/.test(letter)) return res.status(400).json({ success: false, error: "Select a valid drive letter." });
  const stopped = stopStorageMonitor(letter + ":");
  res.json({ success: true, stopped, message: stopped ? "Storage activity monitoring stopped." : "Monitoring was not running for that drive." });
});

app.get("/api/system/info", async (_req, res) => {
  if (process.platform !== "win32") {
    return res.json({
      success: true,
      data: {
        platform: process.platform, isWindows: false, osVersion: os.release(), buildNumber: "",
        architecture: process.arch, processor: os.cpus()[0]?.model || "Unknown",
        totalRam: (os.totalmem() / 1073741824).toFixed(1) + " GB",
        availableRam: (os.freemem() / 1073741824).toFixed(1) + " GB",
        ramUsagePercent: Math.round((1 - os.freemem() / os.totalmem()) * 100),
        diskInfo: { driveLetter: "Unavailable", totalSpace: "Unavailable", freeSpace: "Unavailable", usagePercent: 0, status: "Unavailable" },
        isAdmin: false, internetStatus: "Offline", lastScan: new Date().toISOString(), systemHealth: "Warning",
        defenderStatus: { realTimeProtection: false, antivirusEnabled: false, signatureVersion: "Unavailable", lastUpdate: "Unavailable" }
      }
    });
  }

  try {
    // WMI and Base64 scalar output work with Windows PowerShell 2.0 on Windows 7.
    const ps = "$os=Get-WmiObject -Class Win32_OperatingSystem;$cpu=Get-WmiObject -Class Win32_Processor|Select-Object -First 1;$v=Get-WmiObject -Class Win32_LogicalDisk|Where-Object{$_.DeviceID -eq 'C:'}|Select-Object -First 1;$m=$null;if(Get-Command Get-MpComputerStatus -ErrorAction SilentlyContinue){$m=Get-MpComputerStatus -ErrorAction SilentlyContinue};$ram=[math]::Round($os.TotalVisibleMemorySize/1MB,1);$free=[math]::Round($os.FreePhysicalMemory/1MB,1);$disk=0;$dfree=0;if($v){$disk=[math]::Round($v.Size/1GB,1);$dfree=[math]::Round($v.FreeSpace/1GB,1)};$health='Unavailable';if($v -and $v.Status){$health=$v.Status};$rt=$false;$av=$false;$sig='Unavailable';$updated='Unavailable';if($m){$rt=$m.RealTimeProtectionEnabled;$av=$m.AntivirusEnabled;if($m.AMProductVersion){$sig=$m.AMProductVersion};if($m.AntivirusSignatureLastUpdated){$updated=$m.AntivirusSignatureLastUpdated.ToString('o')}};$values=@($os.Caption,$os.BuildNumber,$os.OSArchitecture,$cpu.Name,$ram,$free,$disk,$dfree,$health,$rt,$av,$sig,$updated);foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};[Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value)))}";
    const fields = decodePowerShellValues((await runPowerShell(ps)).stdout, 13);
    const d = {
      os: fields[0], build: fields[1], arch: fields[2], cpu: fields[3],
      ram: fields[4], free: fields[5], disk: fields[6], dfree: fields[7],
      health: fields[8], rt: fields[9].toLowerCase() === "true", av: fields[10].toLowerCase() === "true",
      sig: fields[11], updated: fields[12]
    };
    const ram = Number(d.ram || 0), free = Number(d.free || 0), disk = Number(d.disk || 0), dfree = Number(d.dfree || 0);
    const admin = await isAdmin();
    let internetStatus: "Connected" | "Limited" | "Offline" = "Offline";
    try {
      const net = await runFile("ping.exe", ["-n", "1", "-w", "2500", "www.microsoft.com"], 7000);
      internetStatus = /TTL=/i.test(net.stdout) ? "Connected" : "Limited";
    } catch (e: any) {
      internetStatus = e?.code === "ENOENT" || e?.code === "ETIMEDOUT" ? "Offline" : "Limited";
    }
    const diskHealthy = ["OK", "HEALTHY", "ONLINE"].includes(String(d.health).toUpperCase());
    const systemHealth = admin && d.rt && d.av && diskHealthy ? "Healthy" : "Warning";
    res.json({
      success: true,
      data: {
        platform: "win32", isWindows: true, osVersion: d.os || "Windows", buildNumber: String(d.build || ""),
        architecture: d.arch || "Unknown", processor: d.cpu || "Unknown",
        totalRam: ram.toFixed(1) + " GB", availableRam: free.toFixed(1) + " GB",
        ramUsagePercent: ram ? Math.round((1 - free / ram) * 100) : 0,
        diskInfo: {
          driveLetter: "C:", totalSpace: disk.toFixed(1) + " GB", freeSpace: dfree.toFixed(1) + " GB",
          usagePercent: disk ? Math.round((1 - dfree / disk) * 100) : 0, status: d.health || "Unavailable"
        },
        isAdmin: admin, internetStatus, lastScan: new Date().toISOString(), systemHealth,
        defenderStatus: { realTimeProtection: d.rt, antivirusEnabled: d.av, signatureVersion: d.sig || "Unavailable", lastUpdate: d.updated || "Unavailable" }
      }
    });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
});


app.get("/api/activation/status", async (_req, res) => {
  if (process.platform !== "win32") return res.status(501).json({ success: false, error: "License activation checks require a Windows host." });
  const [windows, office] = await Promise.all([readWindowsActivationStatus(), readOfficeActivationStatus()]);
  res.json({ success: true, data: { windows, office } });
});

app.post("/api/activation/windows/activate", async (_req, res) => {
  if (process.platform !== "win32") return res.status(501).json({ success: false, message: "Windows activation requires a Windows host.", output: "" });
  if (!(await isAdmin())) return res.status(403).json({ success: false, message: "Administrator privileges are required. Restart the tool as Administrator and retry.", output: "" });
  const slmgrPath = path.win32.join(windowsRoot(), "System32", "slmgr.vbs");
  if (!fs.existsSync(slmgrPath)) return res.status(404).json({ success: false, message: "The Windows licensing script slmgr.vbs was not found.", output: "" });
  try {
    const result = await runFile(cscriptPath(), ["//nologo", slmgrPath, "/ato"], 180000);
    const verify = await readWindowsActivationStatus();
    const output = ["Windows activation request:", result.stdout, result.stderr, "Current status:", verify.output].filter(Boolean).join("\n").trim();
    return res.json({ success: true, message: "The official Windows activation request completed. This does not guarantee activation; confirm the reported status and use a valid license.", output });
  } catch (e: any) {
    const output = [e?.stdout, e?.stderr, e?.message].filter(Boolean).join("\n").trim();
    return res.status(500).json({ success: false, message: "Windows activation could not be completed.", output });
  }
});

app.post("/api/activation/office/activate", async (_req, res) => {
  if (process.platform !== "win32") return res.status(501).json({ success: false, message: "Office activation requires a Windows host.", output: "" });
  if (!(await isAdmin())) return res.status(403).json({ success: false, message: "Administrator privileges are required. Restart the tool as Administrator and retry.", output: "" });
  const officeScript = findOfficeOsppPath();
  if (!officeScript) return res.status(404).json({
    success: false,
    message: "No supported OSPP script was found. Microsoft 365 Apps subscriptions must be checked from an Office app using the licensed account.",
    output: ""
  });
  try {
    const result = await runFile(cscriptPath(), ["//nologo", officeScript, "/act"], 180000);
    const verify = await readOfficeActivationStatus();
    const output = ["Office activation request:", result.stdout, result.stderr, "Current status:", verify.output].filter(Boolean).join("\n").trim();
    return res.json({ success: true, message: "The official Office activation request completed. This does not guarantee activation; confirm the reported status and use a valid Office license.", output });
  } catch (e: any) {
    const output = [e?.stdout, e?.stderr, e?.message].filter(Boolean).join("\n").trim();
    return res.status(500).json({ success: false, message: "Office activation could not be completed.", output });
  }
});

function readRelevantLogLines(logPath: string, pattern: RegExp, limit = 120, sinceTime?: number): { available: boolean; entries: string[] } {
  if (!fs.existsSync(logPath)) return { available: false, entries: [] };
  let fd: number | null = null;
  try {
    // Read only the tail of the log so a long-running machine cannot force the UI
    // to load a multi-gigabyte servicing log into memory.
    fd = fs.openSync(logPath, "r");
    const size = fs.fstatSync(fd).size;
    const length = Math.min(size, 6 * 1024 * 1024);
    const buffer = Buffer.alloc(length);
    fs.readSync(fd, buffer, 0, length, Math.max(0, size - length));
    const lines = buffer.toString("utf8").split(/\r?\n/);
    const entries = lines.filter(line => {
      if (!pattern.test(line)) return false;
      // The UI supplies the scan start time so old historical repair entries
      // are not presented as findings from the current scan.
      if (sinceTime !== undefined) {
        const stamp = line.match(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})/);
        if (!stamp) return false;
        const loggedAt = new Date(stamp[1].replace(" ", "T")).getTime();
        if (Number.isFinite(loggedAt) && loggedAt < sinceTime) return false;
      }
      return true;
    }).slice(-limit);
    return { available: true, entries };
  } catch {
    return { available: false, entries: [] };
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

app.get("/api/system/integrity/details", (req, res) => {
  if (process.platform !== "win32") {
    return res.status(501).json({ success: false, error: "Windows servicing logs are available only on a Windows host." });
  }
  const cbsPath = path.win32.join(windowsRoot(), "Logs", "CBS", "CBS.log");
  const dismPath = path.win32.join(windowsRoot(), "Logs", "DISM", "dism.log");
  const rawSince = typeof req.query.since === "string" ? req.query.since : "";
  const parsedSince = rawSince ? Date.parse(rawSince) : NaN;
  const sinceTime = Number.isFinite(parsedSince) ? parsedSince : undefined;
  const cbs = readRelevantLogLines(
    cbsPath,
    /\[SR\].*(?:cannot repair member file|repairing corrupted file|repair complete|verification 100% complete|verification complete|found corrupt files|integrity violation)|cannot repair member file|failed to repair/i,
    120,
    sinceTime
  );
  const dism = readRelevantLogLines(
    dismPath,
    /0x800f081f|0x800f0906|0x800f0831|source files could not be found|restorehealth|repair failed|corrupt|corruption/i,
    120,
    sinceTime
  );
  const fileIssues = cbs.entries.filter(line => /cannot repair member file|repairing corrupted file|failed to repair/i.test(line));
  res.json({
    success: true,
    data: {
      cbs: { path: cbsPath, available: cbs.available, entries: cbs.entries },
      dism: { path: dismPath, available: dism.available, entries: dism.entries },
      fileIssues
    }
  });
});

app.get("/api/logs", (_req,res) => {
  try { const logs=fs.readdirSync(LOGS_DIR).filter(f=>f.endsWith(".log")).map(filename=>{const p=path.join(LOGS_DIR,filename),s=fs.statSync(p);return {filename,size:s.size,modifiedAt:s.mtime.toISOString(),content:fs.readFileSync(p,"utf8")};}).sort((a,b)=>+new Date(b.modifiedAt)-+new Date(a.modifiedAt));res.json({success:true,logs}); } catch(e){res.status(500).json({success:false,error:String(e)});}
});
app.post("/api/logs",(req,res)=>{const b=req.body||{},op=String(b.operation||"unknown").replace(/[^a-zA-Z0-9_-]/g,"_").slice(0,80);writeLogFile(new Date().toISOString().slice(0,10)+"_"+op+".log","Timestamp: "+new Date().toISOString()+"\nOperation: "+b.operation+"\nCommand: "+b.command+"\nExit Code: "+b.exitCode+"\nResult: "+b.result+"\nSTDOUT:\n"+(b.output||"")+"\nSTDERR:\n"+(b.errorOutput||""));res.json({success:true});});

app.post("/api/execute/cancel", async (req, res) => {
  if (process.platform !== "win32") {
    return res.status(501).json({ success: false, stopped: false, error: "Command cancellation requires a Windows host." });
  }
  const operationId = typeof req.body?.operationId === "string" ? req.body.operationId : "";
  if (!/^[a-zA-Z0-9_-]{8,100}$/.test(operationId)) {
    return res.status(400).json({ success: false, stopped: false, error: "A valid operation ID is required." });
  }
  // Record cancellation even in the small gap between steps or while the command
  // endpoint is checking administrator privileges. The next command for this scan
  // ID will then be rejected rather than accidentally starting after Stop was clicked.
  cancelledOperationIds.add(operationId);
  if (cancelledOperationIds.size > 512) {
    const oldest = cancelledOperationIds.values().next().value;
    if (oldest) cancelledOperationIds.delete(oldest);
  }
  const child = activeCancellableCommands.get(operationId);
  if (!child || !child.pid) {
    return res.json({ success: true, stopped: false, message: "Cancellation recorded. No later command for this scan will start." });
  }

  try {
    await new Promise<void>((resolve, reject) => {
      execFile("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 10000 }, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
    return res.json({ success: true, stopped: true, message: "The active Windows command was terminated." });
  } catch {
    const stopped = child.kill();
    return res.json({
      success: stopped,
      stopped,
      message: stopped
        ? "A stop signal was sent to the active Windows command."
        : "The command could not be stopped directly; the UI will not start another step."
    });
  }
});

app.post("/api/execute",async(req,res)=>{
  const command=typeof req.body?.command==="string"?req.body.command.trim():"", source=typeof req.body?.customSource==="string"?req.body.customSource.trim():"";
  const key=command.toLowerCase().replace(/\s+/g," ");
  if(!command)return res.status(400).json({success:false,error:"Command is required."});
  let spec = COMMANDS[key];
  let args = spec ? [...spec.args] : [];

  if (key === "dism /online /cleanup-image /restorehealth" && source) {
    if (/[&|<>^\"\x60\r\n]/.test(source) || source.length > 260) {
      return res.status(400).json({ success: false, error: "Invalid DISM source path." });
    }
    const isWimSource = /^wim:[a-zA-Z]:\\/.test(source);
    if (!path.win32.isAbsolute(source) && !isWimSource) {
      return res.status(400).json({ success: false, error: "DISM source must be an absolute Windows path." });
    }
    if (!spec) return res.status(403).json({ success: false, error: "Command is not in the strict whitelist." });
    let normalizedSource = source;
    if (!/^(wim|esd):/i.test(source) && /\.(wim|esd)$/i.test(source)) {
      const sourceType = /\.esd$/i.test(source) ? "esd" : "wim";
      normalizedSource = sourceType + ":" + source + ":1";
    }
    args = [...spec.args, "/Source:" + normalizedSource, "/LimitAccess"];
  }

  if (!spec) return res.status(403).json({ success: false, error: "Command is not in the strict whitelist." });
  if (os.release().startsWith("6.1") && key.startsWith("dism /online /cleanup-image")) {
    return res.status(400).json({ success: false, error: "These DISM online image-repair options are not supported on Windows 7. Use SFC or a Windows 7-compatible repair source." });
  }
  if (os.release().startsWith("6.1") && key === "chkdsk c: /scan") {
    return res.status(400).json({ success: false, error: "CHKDSK /scan is not available on Windows 7. Use a supported CHKDSK option instead." });
  }
  if(spec.admin && !(await isAdmin()))return res.status(403).json({success:false,error:"Administrator privileges are required."});
  const rawOperationId = req.body?.operationId;
  if (rawOperationId !== undefined && (typeof rawOperationId !== "string" || !/^[a-zA-Z0-9_-]{8,100}$/.test(rawOperationId))) {
    return res.status(400).json({success:false,error:"Invalid command operation ID."});
  }
  const operationId: string | undefined = typeof rawOperationId === "string" ? rawOperationId : undefined;
  try {
    const r = operationId
      ? await runCancellableFile(spec.exe, args, operationId, 1800000)
      : await runFile(spec.exe, args, 1800000);
    writeLogFile(new Date().toISOString().slice(0,10)+"_cmd_execution.log","COMMAND: "+command+"\nEXIT: 0\n"+r.stdout+"\n"+r.stderr);
    res.json({success:true,command,exitCode:0,stdout:r.stdout,stderr:r.stderr,timestamp:new Date().toISOString(),status:"SUCCESS"});
  } catch(e:any) {
    const code=typeof e?.code==="number"?e.code:1,err=e?.stderr||e?.message||String(e);
    writeLogFile(new Date().toISOString().slice(0,10)+"_cmd_execution.log","COMMAND: "+command+"\nEXIT: "+code+"\n"+(e?.stdout||"")+"\n"+err);
    res.status(500).json({success:false,command,exitCode:code,stdout:e?.stdout||"",stderr:err,error:err});
  }
});


app.get("/api/network/sharing/status", async (_req, res) => {
  if (process.platform !== "win32") {
    return res.status(501).json({ success: false, error: "Network sharing diagnostics require a Windows host." });
  }
  try {
    const ps = "\n$ErrorActionPreference='Stop'\nfunction EmitRow([object[]]$values) {\n  $parts=@()\n  foreach($value in $values) {\n    if($null -eq $value -or [string]$value -eq '') { $value='__EMPTY__' }\n    $parts += [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))\n  }\n  [Console]::Out.WriteLine(($parts -join '|'))\n}\nfunction ReadFirewallProfile($profileName) {\n  try {\n    $key='HKLM:\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy\\'+$profileName\n    $value=(Get-ItemProperty -Path $key -Name EnableFirewall -ErrorAction Stop).EnableFirewall\n    if($value -eq 1) { return 'On' } else { return 'Off' }\n  } catch { return 'Unknown' }\n}\n$os=Get-WmiObject -Class Win32_OperatingSystem\n$ips=@()\n$gateways=@()\n$configs=Get-WmiObject -Class Win32_NetworkAdapterConfiguration -Filter \"IPEnabled=True\"\nforeach($config in $configs) {\n  foreach($ip in @($config.IPAddress)) {\n    if($ip -match '^\\d{1,3}(\\.\\d{1,3}){3}$' -and $ip -notlike '169.254.*' -and $ip -ne '127.0.0.1') { $ips += $ip }\n  }\n  foreach($gateway in @($config.DefaultIPGateway)) { if($gateway) { $gateways += $gateway } }\n}\n$category='Unavailable on this Windows version'\nif(Get-Command Get-NetConnectionProfile -ErrorAction SilentlyContinue) {\n  try {\n    $profile=Get-NetConnectionProfile | Where-Object {$_.IPv4Connectivity -ne 'Disconnected'} | Select-Object -First 1\n    if($profile) { $category=[string]$profile.NetworkCategory }\n  } catch {}\n}\nEmitRow @('META',$env:COMPUTERNAME,$os.Caption,$os.OSArchitecture,($ips -join ', '),($gateways -join ', '),(ReadFirewallProfile 'DomainProfile'),(ReadFirewallProfile 'StandardProfile'),(ReadFirewallProfile 'PublicProfile'),$category)\n$names=@('LanmanServer','LanmanWorkstation','FDResPub','fdPHost','SSDPSRV')\nforeach($name in $names) {\n  $service=Get-WmiObject -Class Win32_Service -Filter (\"Name='\"+$name+\"'\")\n  if($service) {\n    EmitRow @('SERVICE',$service.Name,$service.State,$service.StartMode,$service.DisplayName,'','','','','')\n  } else {\n    EmitRow @('SERVICE',$name,'NotInstalled','Unknown',$name,'','','','','')\n  }\n}\n";
    const rows = decodePowerShellRows((await runPowerShell(ps)).stdout, 10);
    const meta = rows.find(row => row[0] === "META");
    if (!meta) throw new Error("Windows returned incomplete network-sharing information.");
    const services = rows.filter(row => row[0] === "SERVICE").map(row => ({
      name: row[1],
      displayName: row[4] || row[1],
      status: row[2] === "Running" ? "Running" : row[2] === "NotInstalled" ? "NotInstalled" : "Stopped",
      startupType: row[3] === "Auto" ? "Automatic" : row[3] === "Disabled" ? "Disabled" : row[3] === "Manual" ? "Manual" : "Unknown"
    }));
    res.json({
      success: true,
      data: {
        available: true,
        computerName: meta[1] || "",
        windowsVersion: meta[2] || "",
        architecture: meta[3] || "",
        isAdmin: await isAdmin(),
        ipv4Addresses: (meta[4] || "").split(/,\s*/).filter(Boolean),
        gateways: (meta[5] || "").split(/,\s*/).filter(Boolean),
        firewallProfiles: { domain: meta[6] || "Unknown", private: meta[7] || "Unknown", public: meta[8] || "Unknown" },
        networkCategory: meta[9] || "Unknown",
        services
      }
    });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
  }
});

app.post("/api/network/sharing/enable", async (req, res) => {
  if (process.platform !== "win32") {
    return res.status(501).json({ success: false, message: "Network sharing setup requires a Windows host.", results: [] });
  }
  if (req.body?.confirmedTrustedNetwork !== true) {
    return res.status(400).json({ success: false, message: "Confirm that this is a trusted home or office LAN first.", results: [] });
  }
  if (!(await isAdmin())) {
    return res.status(403).json({ success: false, message: "Administrator privileges are required. Restart the app as Administrator and try again.", results: [] });
  }
  try {
    const profileCheck = await runPowerShell("$category='Unavailable';if(Get-Command Get-NetConnectionProfile -ErrorAction SilentlyContinue){$p=Get-NetConnectionProfile|Where-Object{$_.IPv4Connectivity -ne 'Disconnected'}|Select-Object -First 1;if($p){$category=[string]$p.NetworkCategory}};[Console]::Out.WriteLine($category)", 30000);
    const currentCategory = profileCheck.stdout.trim();
    if (currentCategory.toLowerCase() === "public") {
      return res.status(400).json({
        success: false,
        message: "The active network is marked Public. Switch it to Private only if it is a trusted LAN, then retry. No sharing rules were changed.",
        results: []
      });
    }
    const ps = "\n$ErrorActionPreference='Continue'\nfunction EmitRow([object[]]$values) {\n  $parts=@()\n  foreach($value in $values) {\n    if($null -eq $value -or [string]$value -eq '') { $value='__EMPTY__' }\n    $parts += [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))\n  }\n  [Console]::Out.WriteLine(($parts -join '|'))\n}\nfunction EnsureService($name,$startup) {\n  try {\n    $service=Get-WmiObject -Class Win32_Service -Filter (\"Name='\"+$name+\"'\")\n    if(!$service) { EmitRow @('SERVICE',$name,'SKIPPED','Service is not installed on this Windows edition.'); return }\n    if($service.StartMode -eq 'Disabled' -or ($startup -eq 'Automatic' -and $service.StartMode -ne 'Auto') -or ($startup -eq 'Manual' -and $service.StartMode -ne 'Manual')) {\n      Set-Service -Name $name -StartupType $startup -ErrorAction Stop\n    }\n    if((Get-Service -Name $name -ErrorAction Stop).Status -ne 'Running') {\n      Start-Service -Name $name -ErrorAction Stop\n    }\n    $state=[string](Get-Service -Name $name -ErrorAction Stop).Status\n    EmitRow @('SERVICE',$name,$state,('Startup configured as '+$startup))\n  } catch {\n    EmitRow @('SERVICE',$name,'ERROR',$_.Exception.Message)\n  }\n}\nEnsureService 'LanmanServer' 'Automatic'\nEnsureService 'LanmanWorkstation' 'Automatic'\nEnsureService 'FDResPub' 'Automatic'\nEnsureService 'fdPHost' 'Manual'\nEnsureService 'SSDPSRV' 'Manual'\n$rules=@(\n  @('Trust Key Share SMB TCP 445','TCP','445'),\n  @('Trust Key Share NetBIOS TCP 139','TCP','139'),\n  @('Trust Key Share NetBIOS UDP 137','UDP','137'),\n  @('Trust Key Share NetBIOS UDP 138','UDP','138'),\n  @('Trust Key Discovery WS UDP 3702','UDP','3702'),\n  @('Trust Key Discovery WSD TCP 5357','TCP','5357'),\n  @('Trust Key Discovery WSD TCP 5358','TCP','5358'),\n  @('Trust Key Discovery SSDP UDP 1900','UDP','1900')\n)\nforeach($rule in $rules) {\n  $ruleName=[string]$rule[0]\n  try {\n    & netsh.exe advfirewall firewall delete rule ('name='+$ruleName) 2>$null | Out-Null\n    & netsh.exe advfirewall firewall add rule ('name='+$ruleName) 'dir=in' 'action=allow' ('protocol='+$rule[1]) ('localport='+$rule[2]) 'profile=private,domain' 'enable=yes' | Out-Null\n    $code=$LASTEXITCODE\n    if($code -ne 0) { throw ('netsh exited with code '+$code) }\n    EmitRow @('RULE',$ruleName,'OK','Inbound rule enabled for Private and Domain profiles only.')\n  } catch {\n    EmitRow @('RULE',$ruleName,'ERROR',$_.Exception.Message)\n  }\n}\n";
    const rows = decodePowerShellRows((await runPowerShell(ps, 180000)).stdout, 4);
    const results = rows.map(row => ({ type: row[0], name: row[1], status: row[2], details: row[3] }));
    const failures = results.filter(result => result.status === "ERROR");
    res.json({
      success: failures.length === 0,
      message: failures.length === 0
        ? "Network sharing services and private/domain firewall rules were applied. Restart the PC if a service reports that a restart is required."
        : "Sharing setup completed with some errors. Review the failed items below; SMB1 and guest access were not enabled.",
      results
    });
  } catch (e: any) {
    res.status(500).json({
      success: false,
      message: "Could not configure network sharing.",
      results: [{ type: "SYSTEM", name: "PowerShell", status: "ERROR", details: e?.stderr || e?.message || String(e) }]
    });
  }
});

app.get("/api/services", async (_req, res) => {
  if (process.platform !== "win32") return res.status(501).json({ success: false, error: "Windows service information requires a Windows host." });
  try {
    const names = Array.from(SERVICE_ALLOWLIST).map(n => "'" + n + "'").join(",");
    const ps = "$names=@(" + names + ");$items=Get-WmiObject -Class Win32_Service|Where-Object{$names -contains $_.Name}|Select-Object Name,DisplayName,State,StartMode,Description;foreach($s in $items){$values=@($s.Name,$s.DisplayName,$s.State,$s.StartMode,$s.Description);$parts=@();foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};$parts += [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))};[Console]::Out.WriteLine(($parts -join '|'))}";
    const rows = decodePowerShellRows((await runPowerShell(ps)).stdout, 5);
    res.json({ success: true, services: rows.map(s => ({
      id: s[0], name: s[0], displayName: s[1] || s[0],
      status: s[2] === "Running" ? "Running" : "Stopped",
      startupType: s[3] === "Auto" ? "Automatic" : s[3] === "Disabled" ? "Disabled" : "Manual",
      description: s[4] || "", isCritical: ["RpcSs", "WinDefend", "Dhcp", "Dnscache"].includes(s[0])
    })) });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
});

app.post("/api/services/action",async(req,res)=>{
  const name=String(req.body?.name||""),action=String(req.body?.action||"");
  if(!SERVICE_ALLOWLIST.has(name)||!["Start","Stop","Restart"].includes(action))return res.status(400).json({success:false,error:"Invalid service or action."});
  if(SERVICE_START_ONLY.has(name)&&action!=="Start")return res.status(403).json({success:false,error:"This is a protected Windows service. Only Start is permitted through this tool."});
  if(!(await isAdmin()))return res.status(403).json({success:false,error:"Administrator privileges are required."});
  try{
    const ps=action==="Start"?"Start-Service -Name '"+name+"' -ErrorAction Stop":action==="Stop"?"Stop-Service -Name '"+name+"' -Force -ErrorAction Stop":"Restart-Service -Name '"+name+"' -Force -ErrorAction Stop";
    await runPowerShell(ps,120000);
    const s=(await runPowerShell("(Get-Service -Name '"+name+"').Status")).stdout.trim();
    res.json({success:true,name,action,status:s==="Running"?"Running":"Stopped"});
  }catch(e:any){res.status(500).json({success:false,error:e?.stderr||e?.message||String(e)});}
});

app.get("/api/startup", async (_req, res) => {
  if (process.platform !== "win32") return res.status(501).json({ success: false, error: "Windows startup information requires a Windows host." });
  try {
    const ps = "$items=Get-WmiObject -Class Win32_StartupCommand|Select-Object Name,Command,Location,User;foreach($x in $items){$values=@($x.Name,$x.Command,$x.Location,$x.User);$parts=@();foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};$parts += [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))};[Console]::Out.WriteLine(($parts -join '|'))}";
    const rows = decodePowerShellRows((await runPowerShell(ps)).stdout, 4);
    res.json({ success: true, items: rows.map((x, i) => ({
      id: i + "-" + String(x[0] || "startup"), name: x[0] || "Unnamed",
      publisher: x[3] || "System", command: x[1] || "", location: x[2] || "",
      status: "Enabled", impact: "Not measured"
    })) });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
});

app.get("/api/security/defender", async (_req, res) => {
  if (process.platform !== "win32") return res.status(501).json({ success: false, error: "Windows Defender status requires a Windows host." });
  try {
    const ps = "$m=$null;if(Get-Command Get-MpComputerStatus -ErrorAction SilentlyContinue){$m=Get-MpComputerStatus -ErrorAction SilentlyContinue};$rt=$false;$av=$false;$sig='Unavailable';$updated='Unavailable';$age='Unavailable';if($m){$rt=$m.RealTimeProtectionEnabled;$av=$m.AntivirusEnabled;if($m.AMProductVersion){$sig=$m.AMProductVersion};if($m.AntivirusSignatureLastUpdated){$updated=$m.AntivirusSignatureLastUpdated.ToString('o')};if($m.QuickScanAge -ne $null){$age=$m.QuickScanAge}};$values=@($rt,$av,$sig,$updated,$age);foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};[Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value)))}";
    const values = decodePowerShellValues((await runPowerShell(ps)).stdout, 5);
    const age = values[4];
    res.json({ success: true, data: {
      realTimeProtection: values[0].toLowerCase() === "true",
      antivirusEnabled: values[1].toLowerCase() === "true",
      signatureVersion: values[2] || "Unavailable",
      lastUpdate: values[3] || "Unavailable",
      lastScanResult: age === "0" ? "Recent" : age === "Unavailable" ? "Unavailable" : "Not recently scanned"
    } });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
});

app.post("/api/security/quick-scan",async(_req,res)=>{if(!(await isAdmin()))return res.status(403).json({success:false,error:"Administrator privileges are required."});try{const exe=path.join(process.env.ProgramFiles||"C:\\Program Files","Windows Defender","MpCmdRun.exe");const r=await runFile(exe,["-Scan","-ScanType","1"],1800000);res.json({success:true,stdout:r.stdout,stderr:r.stderr,exitCode:0});}catch(e:any){res.status(500).json({success:false,stdout:e?.stdout||"",stderr:e?.stderr||e?.message||String(e),exitCode:typeof e?.code==="number"?e.code:1});}});
app.post("/api/system/restore-point", async (_req, res) => {
  if (process.platform !== "win32") return res.status(501).json({ success: false, error: "Creating a Windows restore point requires a Windows host." });
  if (!(await isAdmin())) return res.status(403).json({ success: false, error: "Administrator privileges are required." });
  try {
    let result;
    if (os.release().startsWith("6.1")) {
      const ps = '$r=Invoke-WmiMethod -Namespace "root\\default" -Class SystemRestore -Name CreateRestorePoint -ArgumentList "Pre_Repair_Tool_Restore",12,100 -ErrorAction Stop;if($r.ReturnValue -ne 0){throw ("System Restore returned error "+$r.ReturnValue)};Write-Output "Restore point created."';
      result = await runPowerShell(ps, 120000);
    } else {
      result = await runPowerShell('Checkpoint-Computer -Description "Pre_Repair_Tool_Restore" -RestorePointType "MODIFY_SETTINGS" -ErrorAction Stop', 120000);
    }
    res.json({ success: true, stdout: result.stdout, stderr: result.stderr });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
  }
});

app.post("/api/system/elevate", async (_req, res) => {
  if (process.platform !== "win32") return res.status(400).json({ success: false, error: "Windows only" });
  if (await isAdmin()) return res.json({ success: true, alreadyAdmin: true });
  try {
    if (process.versions.electron && typeof (global as any).__trustKeyPrepareElevation === "function") {
      (global as any).__trustKeyPrepareElevation();
    }
    const executable = psQuote(process.execPath);
    const args = (process.versions.electron ? ["--relaunch-as-admin"] : process.argv.slice(1)).map(psQuote).join(",");
    const workingDirectory = psQuote(process.cwd());
    const script = "$exe=" + executable + ";$a=@(" + args + ");$wd=" + workingDirectory + ";Start-Process -FilePath $exe -ArgumentList $a -WorkingDirectory $wd -Verb RunAs";
    await runPowerShell(script, 30000);
    res.json({ success: true, relaunching: true, message: "Administrator instance is starting." });
    setTimeout(() => process.exit(0), 500);
  } catch (e: any) {
    if (process.versions.electron && typeof (global as any).__trustKeyRestoreSingleInstanceLock === "function") {
      (global as any).__trustKeyRestoreSingleInstanceLock();
    }
    res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
  }
});

app.post("/api/system/restart",async(_req,res)=>{if(!(await isAdmin()))return res.status(403).json({success:false,error:"Administrator privileges are required."});res.json({success:true,message:"Windows restart scheduled in 5 seconds."});setTimeout(()=>{void runFile("shutdown.exe",["/r","/t","5","/d","p:0:0","/c","Windows Repair Tool restart"]).catch(console.error);},100);});

app.post("/api/report/export",(req,res)=>{
  const d=req.body?.reportData||{},fmt=req.body?.format,t=new Date().toISOString().replace(/[:.]/g,"-");
  if(fmt==="json"){res.setHeader("Content-Type","application/json");res.setHeader("Content-Disposition","attachment; filename=Windows_Repair_Report_"+t+".json");return res.send(JSON.stringify(d,null,2));}
  if(fmt==="html"){const esc=(v:any)=>String(v??"").replace(/[<>&"']/g,c=>({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;","'":"&#39;"} as any)[c]);const h="<!doctype html><html><head><meta charset='utf-8'><title>Windows Repair Report</title></head><body><h1>Windows Repair Report</h1><p>System: "+esc(d.windowsVersion)+" ("+esc(d.architecture)+")</p><p>Build: "+esc(d.buildNumber)+"</p><p>Administrator: "+(d.isAdmin?"YES":"NO")+"</p><p>SFC: "+esc(d.sfcStatus)+"</p><p>DISM: "+esc(d.dismStatus)+"</p><p>Disk: "+esc(d.diskStatus)+"</p><p>Network: "+esc(d.networkStatus)+"</p><p>Found: "+esc(d.problemsFound ?? "Not determined")+" | Repaired: "+esc(d.problemsRepaired ?? "Not determined")+" | Remaining: "+esc(d.problemsRemaining ?? "Not determined")+"</p><p>"+esc(d.recommendation)+"</p></body></html>";res.setHeader("Content-Type","text/html");res.setHeader("Content-Disposition","attachment; filename=Windows_Repair_Report_"+t+".html");return res.send(h);}
  const txt="WINDOWS REPAIR REPORT\nGenerated: "+new Date().toLocaleString()+"\nComputer: "+(d.computerName||"Unknown")+"\nWindows: "+(d.windowsVersion||"Unknown")+"\nBuild: "+(d.buildNumber||"Unknown")+"\nAdministrator: "+(d.isAdmin?"YES":"NO")+"\n\nSFC: "+(d.sfcStatus||"Unknown")+"\nDISM: "+(d.dismStatus||"Unknown")+"\nDisk: "+(d.diskStatus||"Unknown")+"\nNetwork: "+(d.networkStatus||"Unknown")+"\n\nProblems Found: "+(d.problemsFound??"Not determined")+"\nProblems Repaired: "+(d.problemsRepaired??"Not determined")+"\nProblems Remaining: "+(d.problemsRemaining??"Not determined")+"\n\nRecommendation: "+(d.recommendation||"Review command output.");res.setHeader("Content-Type","text/plain");res.setHeader("Content-Disposition","attachment; filename=Windows_Repair_Report_"+t+".txt");return res.send(txt);
});
async function startServer() {
  const isDevelopment = process.env.npm_lifecycle_event === "dev" || process.env.NODE_ENV === "development";
  if (isDevelopment) {
    const { createServer } = await import("vite");
    const vite = await createServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    const distPath = process.env.TRUSTKEY_APP_DIST || path.join(process.cwd(), "dist");
    if (!fs.existsSync(path.join(distPath, "index.html"))) {
      throw new Error("Production assets were not found. Build on a supported development machine before running the production server.");
    }
    app.use(express.static(distPath));
    app.get("*", (_req, res) => res.sendFile(path.join(distPath, "index.html")));
  }
  app.listen(PORT, "127.0.0.1", () => {
    console.log("Windows Repair Tool server running on http://127.0.0.1:" + PORT);
  });
}

startServer();
