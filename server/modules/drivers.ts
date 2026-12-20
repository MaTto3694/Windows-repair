import fs from "fs";
import path from "path";
import type { Express } from "express";
import { decodePowerShellRows, psQuote, runFileBuffer, runPowerShell } from "../core/exec";
import { updateDiagnosticReport, writeLogFile } from "../core/logs";
import { getWindowsGeneration, isAdmin, windowsRoot } from "../core/os";

export interface ProblemDevice {
  name: string;
  deviceId: string;
  errorCode: number;
  manufacturer: string;
  pnpClass: string;
}

export interface InstalledDriver {
  deviceName: string;
  deviceClass: string;
  provider: string;
  version: string;
  date: string;
  isSigned: boolean;
  infName: string;
}

export interface DriverUpdateItem {
  id: string;
  title: string;
  driverClass: string;
  driverManufacturer: string;
  driverModel: string;
  driverVerDate: string;
  sizeBytes: number;
}

function formatWmiDate(raw: string): string {
  // WMI DMTF date: YYYYMMDDHHMMSS...
  if (/^\d{8}/.test(raw)) {
    return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
  }
  return raw || "";
}

export function registerDriverRoutes(app: Express): void {
  app.get("/api/drivers/list", async (_req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Driver diagnostics require a Windows host." });
    }
    try {
      const ps = [
        "function Emit([string]$tag,[object[]]$vals){$p=@($tag);foreach($v in $vals){if($null -eq $v -or [string]$v -eq ''){$v='__EMPTY__'};$p+=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$v))};[Console]::Out.WriteLine(($p -join '|'))};",
        "$probs=@(Get-WmiObject -Class Win32_PnPEntity -Filter 'ConfigManagerErrorCode <> 0' -ErrorAction SilentlyContinue);",
        "foreach($d in $probs){Emit 'PROB' @($d.Name,$d.DeviceID,$d.ConfigManagerErrorCode,$d.Manufacturer,$d.PNPClass,'','')};",
        "$drvs=@(Get-WmiObject -Class Win32_PnPSignedDriver -ErrorAction SilentlyContinue|Where-Object{$_.DeviceName -and $_.DriverVersion}|Select-Object -First 250);",
        "foreach($r in $drvs){Emit 'DRV' @($r.DeviceName,$r.DeviceClass,$r.DriverProviderName,$r.DriverVersion,$r.DriverDate,$r.IsSigned,$r.InfName)};",
      ].join("");

      const rows = decodePowerShellRows((await runPowerShell(ps, 45000)).stdout, 8);
      const problemDevices: ProblemDevice[] = rows
        .filter((r) => r[0] === "PROB")
        .map((r) => ({
          name: r[1] || "Unknown Device",
          deviceId: r[2] || "",
          errorCode: Number(r[3]) || 0,
          manufacturer: r[4] || "Unknown",
          pnpClass: r[5] || "Unknown",
        }));

      const drivers: InstalledDriver[] = rows
        .filter((r) => r[0] === "DRV")
        .map((r) => ({
          deviceName: r[1],
          deviceClass: r[2] || "Other",
          provider: r[3] || "Unknown",
          version: r[4] || "",
          date: formatWmiDate(r[5]),
          isSigned: r[6].toLowerCase() === "true",
          infName: r[7] || "",
        }))
        .sort((a, b) => a.deviceClass.localeCompare(b.deviceClass) || a.deviceName.localeCompare(b.deviceName));

      updateDiagnosticReport({
        drivers: {
          timestamp: new Date().toISOString(),
          totalDrivers: drivers.length,
          problemDevices: problemDevices.length,
        },
      });

      res.json({ success: true, data: { problemDevices, drivers } });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  // Official Windows Update Driver Search (works on Windows 7, 8, 10, 11 via COM Microsoft.Update.Session)
  app.post("/api/drivers/updates/check", async (_req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Windows Update driver search requires Windows." });
    }
    try {
      const ps = [
        "$ErrorActionPreference='Stop';",
        "$session=New-Object -ComObject Microsoft.Update.Session;",
        "$searcher=$session.CreateUpdateSearcher();",
        "$result=$searcher.Search(\"IsInstalled=0 and Type='Driver' and IsHidden=0\");",
        "foreach($u in $result.Updates){",
        "  $vals=@($u.Identity.UpdateID,$u.Title,$u.DriverClass,$u.DriverManufacturer,$u.DriverModel,($u.DriverVerDate.ToString('yyyy-MM-dd')),$u.MaxDownloadSize);",
        "  $parts=@();foreach($v in $vals){if($null -eq $v -or [string]$v -eq ''){$v='__EMPTY__'};$parts+=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$v))};",
        "  [Console]::Out.WriteLine(($parts -join '|'))",
        "}",
      ].join("");

      const out = (await runPowerShell(ps, 120000)).stdout;
      const rows = decodePowerShellRows(out, 7);
      const updates: DriverUpdateItem[] = rows.map((r) => ({
        id: r[0],
        title: r[1],
        driverClass: r[2] || "Driver",
        driverManufacturer: r[3] || "Microsoft / OEM",
        driverModel: r[4] || "",
        driverVerDate: r[5] || "",
        sizeBytes: Number(r[6]) || 0,
      }));

      updateDiagnosticReport({
        drivers: {
          timestamp: new Date().toISOString(),
          totalDrivers: 0,
          problemDevices: 0,
          availableUpdates: updates.length,
        },
      });

      res.json({ success: true, data: { updates } });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  app.post("/api/drivers/updates/install", async (req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Driver installation requires Windows." });
    }
    if (!(await isAdmin())) {
      return res.status(403).json({ success: false, error: "Administrator privileges are required." });
    }
    const updateIds: string[] = Array.isArray(req.body?.updateIds)
      ? req.body.updateIds.filter((id: any) => typeof id === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(id))
      : [];
    if (updateIds.length === 0) {
      return res.status(400).json({ success: false, error: "Select at least one driver update to install." });
    }

    try {
      const idArray = updateIds.map(psQuote).join(",");
      const ps = [
        "$ErrorActionPreference='Stop';",
        `$ids=@(${idArray});`,
        "$session=New-Object -ComObject Microsoft.Update.Session;",
        "$searcher=$session.CreateUpdateSearcher();",
        "$found=$searcher.Search(\"IsInstalled=0 and Type='Driver' and IsHidden=0\");",
        "$toInstall=New-Object -ComObject Microsoft.Update.UpdateColl;",
        "foreach($u in $found.Updates){if($ids -contains $u.Identity.UpdateID){if(-not $u.EulaAccepted){$u.AcceptEula()};[void]$toInstall.Add($u)}};",
        "if($toInstall.Count -eq 0){throw 'Selected driver updates are no longer available.'};",
        "$dl=$session.CreateUpdateDownloader();$dl.Updates=$toInstall;$dlRes=$dl.Download();",
        "$inst=$session.CreateUpdateInstaller();$inst.Updates=$toInstall;$res=$inst.Install();",
        "[Console]::Out.WriteLine(('RESULT|'+$res.ResultCode+'|'+$res.RebootRequired+'|'+$toInstall.Count));",
      ].join("");

      const stdout = (await runPowerShell(ps, 600000)).stdout;
      const line = stdout.split(/\r?\n/).find((l) => l.startsWith("RESULT|")) || "RESULT|0|False|0";
      const parts = line.split("|");
      const resultCode = Number(parts[1]) || 0;
      const rebootRequired = (parts[2] || "").toLowerCase() === "true";
      const count = Number(parts[3]) || 0;
      // Windows Update ResultCode: 2 = Succeeded, 3 = SucceededWithErrors
      const ok = resultCode === 2 || resultCode === 3;

      writeLogFile(
        new Date().toISOString().slice(0, 10) + "_driver_updates.log",
        `Driver Update Install\nIDs: ${updateIds.join(", ")}\nResultCode: ${resultCode}\nRebootRequired: ${rebootRequired}`
      );

      res.status(ok ? 200 : 500).json({
        success: ok,
        resultCode,
        rebootRequired,
        installedCount: count,
        message: ok
          ? `Installed ${count} official driver update(s).${rebootRequired ? " Restart required." : ""}`
          : `Windows Update installer returned code ${resultCode}.`,
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  app.post("/api/drivers/backup", async (req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Driver backup requires Windows." });
    }
    if (!(await isAdmin())) {
      return res.status(403).json({ success: false, error: "Administrator privileges are required." });
    }
    const rawDest = typeof req.body?.destination === "string" ? req.body.destination.trim() : "";
    if (!rawDest || !/^[A-Za-z]:\\/.test(rawDest) || /[&|<>^"\r\n]/.test(rawDest)) {
      return res.status(400).json({ success: false, error: "Enter a valid absolute Windows destination folder (e.g. D:\\DriversBackup)." });
    }

    try {
      if (!fs.existsSync(rawDest)) fs.mkdirSync(rawDest, { recursive: true });
      const winGen = getWindowsGeneration();
      let output = "";
      if (winGen === "win7") {
        // Windows 7 pnputil lacks /export-driver; safely copy DriverStore FileRepository
        const src = path.win32.join(windowsRoot(), "System32", "DriverStore", "FileRepository");
        const r = await runFileBuffer("robocopy.exe", [src, rawDest, "/E", "/R:1", "/W:1", "/NP"], { timeout: 300000 });
        output = r.stdout || r.stderr;
        if (r.exitCode > 7) throw new Error(output || `robocopy exited with ${r.exitCode}`);
      } else {
        const r = await runFileBuffer("pnputil.exe", ["/export-driver", "*", rawDest], { timeout: 300000 });
        output = r.stdout || r.stderr;
        if (r.exitCode !== 0) {
          // Fallback to PowerShell Export-WindowsDriver
          const psRes = await runPowerShell(`Export-WindowsDriver -Online -Destination ${psQuote(rawDest)} | Out-String`, 300000);
          output = psRes.stdout;
        }
      }

      writeLogFile(
        new Date().toISOString().slice(0, 10) + "_driver_backup.log",
        `Driver Backup to ${rawDest}\n${output}`
      );
      updateDiagnosticReport({
        backup: { timestamp: new Date().toISOString(), lastAction: "Drivers Backup", destination: rawDest },
      });

      res.json({ success: true, destination: rawDest, output });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });
}
