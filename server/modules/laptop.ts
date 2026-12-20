import fs from "fs";
import path from "path";
import type { Express } from "express";
import { decodePowerShellValues, runFileBuffer, runPowerShell } from "../core/exec";
import { updateDiagnosticReport, writeLogFile } from "../core/logs";
import { getWindowsGeneration } from "../core/os";
import { getAppDataDir } from "../core/settings";

export interface BatteryHealthInfo {
  present: boolean;
  name: string;
  manufacturer: string;
  chemistry: string;
  chargePercent: number | null;
  status: string;
  isCharging: boolean;
  powerOnline: boolean;
  designCapacityMWh: number | null;
  fullChargeCapacityMWh: number | null;
  healthPercent: number | null;
  wearPercent: number | null;
  cycleCount: number | null;
  voltageMv: number | null;
  verdict: "excellent" | "good" | "fair" | "poor" | "no_battery" | "unknown";
  note?: string;
}

function mapChemistry(code: number): string {
  const map: Record<number, string> = {
    1: "Other",
    2: "Unknown",
    3: "Lead Acid",
    4: "Nickel Cadmium",
    5: "Nickel Metal Hydride",
    6: "Lithium-ion (Li-Ion)",
    7: "Zinc Air",
    8: "Lithium Polymer (Li-Po)",
  };
  return map[code] || "Lithium-ion";
}

function mapBatteryStatus(code: number): { label: string; charging: boolean } {
  // Win32_Battery BatteryStatus codes
  switch (code) {
    case 1:
      return { label: "Discharging", charging: false };
    case 2:
      return { label: "AC Connected / Full", charging: false };
    case 3:
      return { label: "Fully Charged", charging: false };
    case 4:
      return { label: "Low", charging: false };
    case 5:
      return { label: "Critical", charging: false };
    case 6:
    case 7:
    case 8:
    case 9:
      return { label: "Charging", charging: true };
    default:
      return { label: "Unknown", charging: false };
  }
}

export async function readBatteryHealth(): Promise<BatteryHealthInfo> {
  if (process.platform !== "win32") {
    return {
      present: false,
      name: "Unavailable",
      manufacturer: "",
      chemistry: "",
      chargePercent: null,
      status: "Non-Windows",
      isCharging: false,
      powerOnline: true,
      designCapacityMWh: null,
      fullChargeCapacityMWh: null,
      healthPercent: null,
      wearPercent: null,
      cycleCount: null,
      voltageMv: null,
      verdict: "no_battery",
      note: "Battery WMI diagnostics require Windows.",
    };
  }

  const ps = [
    "$b=Get-WmiObject -Class Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1;",
    "if(-not $b){[Console]::Out.WriteLine('NO_BATTERY');exit 0};",
    "$static=$null;$full=$null;$cycle=$null;$bst=$null;",
    "try{$static=Get-WmiObject -Namespace root\\wmi -Class BatteryStaticData -ErrorAction SilentlyContinue | Select-Object -First 1}catch{};",
    "try{$full=Get-WmiObject -Namespace root\\wmi -Class BatteryFullChargedCapacity -ErrorAction SilentlyContinue | Select-Object -First 1}catch{};",
    "try{$cycle=Get-WmiObject -Namespace root\\wmi -Class BatteryCycleCount -ErrorAction SilentlyContinue | Select-Object -First 1}catch{};",
    "try{$bst=Get-WmiObject -Namespace root\\wmi -Class BatteryStatus -ErrorAction SilentlyContinue | Select-Object -First 1}catch{};",
    "$designCap=if($static -and $static.DesignedCapacity){$static.DesignedCapacity}else{$b.DesignCapacity};",
    "$fullCap=if($full -and $full.FullChargedCapacity){$full.FullChargedCapacity}else{$b.FullChargeCapacity};",
    "$cycles=if($cycle -and $cycle.CycleCount -ne $null){$cycle.CycleCount}else{''};",
    "$mfr=if($static -and $static.ManufactureName){$static.ManufactureName}else{''};",
    "$volt=if($bst -and $bst.Voltage){$bst.Voltage}else{$b.DesignVoltage};",
    "$ac=if($bst -and $bst.PowerOnline -ne $null){$bst.PowerOnline}else{$b.BatteryStatus -eq 2 -or $b.BatteryStatus -eq 6};",
    "$vals=@($b.Name,$mfr,$b.Chemistry,$b.EstimatedChargeRemaining,$b.BatteryStatus,$designCap,$fullCap,$cycles,$volt,$ac);",
    "foreach($v in $vals){if($null -eq $v -or [string]$v -eq ''){$v='__EMPTY__'};[Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$v)))}",
  ].join("");

  const raw = (await runPowerShell(ps, 20000)).stdout.trim();
  if (raw === "NO_BATTERY") {
    return {
      present: false,
      name: "No Battery Detected",
      manufacturer: "",
      chemistry: "",
      chargePercent: null,
      status: "No Battery",
      isCharging: false,
      powerOnline: true,
      designCapacityMWh: null,
      fullChargeCapacityMWh: null,
      healthPercent: null,
      wearPercent: null,
      cycleCount: null,
      voltageMv: null,
      verdict: "no_battery",
      note: "Desktop PC or laptop battery is disconnected / dead.",
    };
  }

  const f = decodePowerShellValues(raw, 10);
  const chargePercent = f[3] !== "" && Number.isFinite(Number(f[3])) ? Number(f[3]) : null;
  const statusInfo = mapBatteryStatus(Number(f[4]));
  const designCapacityMWh = Number(f[5]) > 0 ? Number(f[5]) : null;
  const fullChargeCapacityMWh = Number(f[6]) > 0 ? Number(f[6]) : null;
  const cycleCount = f[7] !== "" && Number.isFinite(Number(f[7])) && Number(f[7]) >= 0 ? Number(f[7]) : null;
  const voltageMv = Number(f[8]) > 0 ? Number(f[8]) : null;
  const powerOnline = f[9].toLowerCase() === "true";

  let healthPercent: number | null = null;
  let wearPercent: number | null = null;
  if (designCapacityMWh && fullChargeCapacityMWh) {
    healthPercent = Math.min(100, Math.max(0, Math.round((fullChargeCapacityMWh / designCapacityMWh) * 1000) / 10));
    wearPercent = Math.max(0, Math.round((100 - healthPercent) * 10) / 10);
  }

  let verdict: BatteryHealthInfo["verdict"] = "unknown";
  if (healthPercent !== null) {
    if (healthPercent >= 85) verdict = "excellent";
    else if (healthPercent >= 70) verdict = "good";
    else if (healthPercent >= 50) verdict = "fair";
    else verdict = "poor";
  }

  return {
    present: true,
    name: f[0] || "Laptop Battery",
    manufacturer: f[1] || "Unknown",
    chemistry: mapChemistry(Number(f[2])),
    chargePercent,
    status: statusInfo.label,
    isCharging: statusInfo.charging,
    powerOnline,
    designCapacityMWh,
    fullChargeCapacityMWh,
    healthPercent,
    wearPercent,
    cycleCount,
    voltageMv,
    verdict,
  };
}

export function registerLaptopRoutes(app: Express): void {
  app.get("/api/laptop/battery", async (_req, res) => {
    try {
      const data = await readBatteryHealth();
      res.json({ success: true, data });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  app.post("/api/laptop/battery/report", async (_req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Battery report requires Windows." });
    }
    if (getWindowsGeneration() === "win7") {
      return res.status(400).json({
        success: false,
        error: "powercfg /batteryreport requires Windows 8, 10, or 11. Battery health metrics above already work on Windows 7.",
      });
    }
    try {
      const outPath = path.join(getAppDataDir(), "battery-report.html");
      const r = await runFileBuffer("powercfg.exe", ["/batteryreport", "/output", outPath], { timeout: 30000 });
      if (r.exitCode !== 0 || !fs.existsSync(outPath)) {
        return res.status(500).json({ success: false, error: r.stderr || r.stdout || "Could not generate Windows battery report." });
      }
      const html = fs.readFileSync(outPath, "utf8");
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Content-Disposition", "attachment; filename=Windows_Battery_Report.html");
      return res.send(html);
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || String(e) });
    }
  });

  // Save interactive used-laptop inspection results into the real diagnostic report
  app.post("/api/laptop/inspection/save", (req, res) => {
    const b = req.body || {};
    const record = {
      timestamp: new Date().toISOString(),
      batteryHealthPercent: typeof b.batteryHealthPercent === "number" ? b.batteryHealthPercent : null,
      batteryCycles: typeof b.batteryCycles === "number" ? b.batteryCycles : null,
      screenStatus: String(b.screenStatus || "untested"),
      keyboardStatus: String(b.keyboardStatus || "untested"),
      keyboardTestedCount: Number(b.keyboardTestedCount || 0),
      audioStatus: String(b.audioStatus || "untested"),
      cameraStatus: String(b.cameraStatus || "untested"),
      touchpadStatus: String(b.touchpadStatus || "untested"),
      diskSummary: String(b.diskSummary || "Not checked"),
      notes: String(b.notes || "").slice(0, 1000),
    };
    updateDiagnosticReport({ laptopInspection: record });
    writeLogFile(
      new Date().toISOString().slice(0, 10) + "_laptop_inspection.log",
      `Used Laptop Inspection Saved\n${JSON.stringify(record, null, 2)}`
    );
    res.json({ success: true, data: record });
  });
}
