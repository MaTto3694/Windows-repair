import fs from "fs";
import os from "os";
import path from "path";
import type { Express } from "express";
import { decodePowerShellRows, runFileBuffer, runPowerShell } from "../core/exec";
import { updateDiagnosticReport, writeLogFile } from "../core/logs";
import { getWindowsGeneration, isAdmin } from "../core/os";

export interface RestorePointItem {
  sequenceNumber: number;
  description: string;
  creationTime: string;
  type: string;
}

function formatWmiDateTime(raw: string): string {
  if (/^\d{14}/.test(raw)) {
    return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)} ${raw.slice(8, 10)}:${raw.slice(10, 12)}`;
  }
  return raw || "";
}

function getKnownUserFolders() {
  const home = os.homedir();
  return [
    { id: "desktop", name: "Desktop", path: path.join(home, "Desktop") },
    { id: "documents", name: "Documents", path: path.join(home, "Documents") },
    { id: "pictures", name: "Pictures", path: path.join(home, "Pictures") },
    { id: "downloads", name: "Downloads", path: path.join(home, "Downloads") },
  ].filter((f) => fs.existsSync(f.path));
}

export function registerBackupRoutes(app: Express): void {
  app.get("/api/backup/overview", async (_req, res) => {
    const userFolders = getKnownUserFolders();
    if (process.platform !== "win32") {
      return res.json({
        success: true,
        data: { isWindows: false, isAdmin: false, restorePoints: [], userFolders },
      });
    }

    try {
      const ps = [
        "$items=@(Get-WmiObject -Namespace root\\default -Class SystemRestore -ErrorAction SilentlyContinue);",
        "foreach($r in $items){",
        "  $vals=@($r.SequenceNumber,$r.Description,$r.CreationTime,$r.RestorePointType);",
        "  $parts=@();foreach($v in $vals){if($null -eq $v -or [string]$v -eq ''){$v='__EMPTY__'};$parts+=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$v))};",
        "  [Console]::Out.WriteLine(($parts -join '|'))",
        "}",
      ].join("");
      const rows = decodePowerShellRows((await runPowerShell(ps, 20000)).stdout, 4);
      const restorePoints: RestorePointItem[] = rows
        .map((r) => ({
          sequenceNumber: Number(r[0]) || 0,
          description: r[1] || "Restore Point",
          creationTime: formatWmiDateTime(r[2]),
          type: r[3] || "",
        }))
        .reverse();

      res.json({
        success: true,
        data: {
          isWindows: true,
          isAdmin: await isAdmin(),
          restorePoints,
          userFolders,
        },
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  app.post("/api/system/restore-point", async (req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Creating a Windows restore point requires a Windows host." });
    }
    if (!(await isAdmin())) {
      return res.status(403).json({ success: false, error: "Administrator privileges are required." });
    }
    const rawLabel = typeof req.body?.description === "string" ? req.body.description.trim() : "";
    const label = (rawLabel || "TrustKey_Repair_Restore").replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 60) || "TrustKey_Repair_Restore";

    try {
      let result: { stdout: string; stderr: string };
      if (getWindowsGeneration() === "win7") {
        const ps = `$r=Invoke-WmiMethod -Namespace "root\\default" -Class SystemRestore -Name CreateRestorePoint -ArgumentList "${label}",12,100 -ErrorAction Stop;if($r.ReturnValue -ne 0){throw ("System Restore returned error "+$r.ReturnValue)};Write-Output "Restore point created."`;
        result = await runPowerShell(ps, 120000);
      } else {
        result = await runPowerShell(
          `Checkpoint-Computer -Description "${label}" -RestorePointType "MODIFY_SETTINGS" -ErrorAction Stop; Write-Output "Restore point created."`,
          120000
        );
      }
      updateDiagnosticReport({
        backup: { timestamp: new Date().toISOString(), lastAction: `Restore Point: ${label}` },
      });
      res.json({ success: true, stdout: result.stdout, stderr: result.stderr });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  // Safe file backup via robocopy with live SSE streaming
  app.post("/api/backup/files/run", async (req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Windows Robocopy backup requires a Windows host." });
    }
    const sources: string[] = Array.isArray(req.body?.sources) ? req.body.sources : [];
    const rawDest = typeof req.body?.destination === "string" ? req.body.destination.trim() : "";
    const operationId = typeof req.body?.operationId === "string" ? req.body.operationId : undefined;

    if (sources.length === 0) {
      return res.status(400).json({ success: false, error: "Select at least one source folder to back up." });
    }
    if (!rawDest || !/^[A-Za-z]:\\/.test(rawDest) || /[&|<>^"\r\n]/.test(rawDest)) {
      return res.status(400).json({ success: false, error: "Enter a valid absolute destination path (e.g. D:\\TrustKeyBackup)." });
    }

    const stamp = new Date().toISOString().slice(0, 10);
    const results: Array<{ source: string; target: string; success: boolean; exitCode: number; output: string }> = [];

    for (const src of sources) {
      if (typeof src !== "string" || !/^[A-Za-z]:\\/.test(src) || !fs.existsSync(src)) {
        results.push({ source: String(src), target: rawDest, success: false, exitCode: 16, output: "Source folder not found." });
        continue;
      }
      const folderName = path.win32.basename(src) || "Folder";
      const target = path.win32.join(rawDest, `Backup_${stamp}`, folderName);
      if (target.toLowerCase().startsWith(src.toLowerCase() + "\\") || target.toLowerCase() === src.toLowerCase()) {
        results.push({ source: src, target, success: false, exitCode: 16, output: "Destination cannot be inside the source folder." });
        continue;
      }

      try {
        if (!fs.existsSync(target)) fs.mkdirSync(target, { recursive: true });
        // Robocopy exit codes 0-7 indicate success (copied/extra/skipped); >=8 indicates failure
        const r = await runFileBuffer(
          "robocopy.exe",
          [src, target, "/E", "/XJ", "/R:1", "/W:1", "/NP", "/NDL"],
          { timeout: 1800000, operationId }
        );
        const ok = r.exitCode <= 7 && !r.cancelled;
        results.push({
          source: src,
          target,
          success: ok,
          exitCode: r.exitCode,
          output: [r.stdout, r.stderr].filter(Boolean).join("\n").trim().slice(-4000),
        });
        if (r.cancelled) break;
      } catch (err) {
        results.push({ source: src, target, success: false, exitCode: 16, output: String(err) });
      }
    }

    const allOk = results.length > 0 && results.every((r) => r.success);
    writeLogFile(
      new Date().toISOString().slice(0, 10) + "_files_backup.log",
      `Files Backup to ${rawDest}\n${JSON.stringify(results, null, 2)}`
    );
    updateDiagnosticReport({
      backup: { timestamp: new Date().toISOString(), lastAction: "User Files Backup", destination: rawDest },
    });

    res.status(allOk ? 200 : 500).json({ success: allOk, destination: rawDest, results });
  });

  app.post("/api/backup/wifi", async (req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Wi-Fi profile export requires Windows." });
    }
    const rawDest = typeof req.body?.destination === "string" ? req.body.destination.trim() : "";
    if (!rawDest || !/^[A-Za-z]:\\/.test(rawDest) || /[&|<>^"\r\n]/.test(rawDest)) {
      return res.status(400).json({ success: false, error: "Enter a valid destination folder (e.g. D:\\WiFiBackup)." });
    }
    try {
      if (!fs.existsSync(rawDest)) fs.mkdirSync(rawDest, { recursive: true });
      const r = await runFileBuffer("netsh.exe", ["wlan", "export", "profile", "key=clear", `folder=${rawDest}`], {
        timeout: 30000,
      });
      const ok = r.exitCode === 0;
      updateDiagnosticReport({
        backup: { timestamp: new Date().toISOString(), lastAction: "Wi-Fi Profiles Export", destination: rawDest },
      });
      res.status(ok ? 200 : 500).json({ success: ok, destination: rawDest, output: r.stdout || r.stderr });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || String(e) });
    }
  });
}
