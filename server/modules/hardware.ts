import fs from "fs";
import os from "os";
import path from "path";
import { Worker } from "worker_threads";
import type { Express } from "express";
import { decodePowerShellRows, decodePowerShellValues, runFile, runPowerShell } from "../core/exec";
import { updateDiagnosticReport, writeLogFile } from "../core/logs";
import { isAdmin } from "../core/os";
import { loadSettings } from "../core/settings";

export interface SensorSnapshot {
  source: "LibreHardwareMonitor" | "WMI" | "Unavailable";
  requiresAdmin?: boolean;
  cpuTempC: number | null;
  cpuCoreTemps: number[];
  cpuClockMHz: number | null;
  cpuLoadPercent: number | null;
  gpuName: string | null;
  gpuTempC: number | null;
  motherboardName: string | null;
  fans: Array<{ name: string; rpm: number }>;
  diskTemps: Array<{ name: string; tempC: number | null; wearPercent: number | null }>;
  note?: string;
}

export interface RamModuleInfo {
  slot: string;
  capacityGB: number;
  speedMHz: number | null;
  manufacturer: string;
  partNumber: string;
}

export interface DiskHealthInfo {
  index: number;
  model: string;
  interfaceType: string;
  mediaType: string;
  sizeGB: number;
  status: string;
  predictFailure: boolean;
  tempC: number | null;
  wearPercent: number | null;
  readErrors: number | null;
  reallocatedSectors: number | null;
  powerOnHours: number | null;
  healthStatus: "Healthy" | "Warning" | "Critical";
}

export interface StressSample {
  elapsedSec: number;
  cpuLoadPercent: number;
  cpuTempC: number | null;
  cpuClockMHz: number | null;
  ramUsagePercent: number;
}

interface StressState {
  running: boolean;
  mode: "cpu" | "ram" | "both";
  threads: number;
  ramMB: number;
  durationSec: number;
  thermalCutoffC: number;
  startedAt: string | null;
  endedAt: string | null;
  elapsedSec: number;
  peakTempC: number | null;
  currentTempC: number | null;
  peakCpuLoad: number;
  minClockMHz: number | null;
  maxClockMHz: number | null;
  throttlingDetected: boolean;
  stoppedReason: "completed" | "user_stopped" | "thermal_cutoff" | "error" | null;
  verdict: "running" | "pass" | "warning_hot" | "throttling" | "thermal_cutoff" | "stopped" | null;
  samples: StressSample[];
  sensorSource: string;
}

let stressWorkers: Worker[] = [];
let stressRamBuffers: Buffer[] = [];
let stressInterval: NodeJS.Timeout | null = null;
let stressPollBusy = false;
let prevCpuTimes: os.CpuInfo[] | null = null;

const stressState: StressState = {
  running: false,
  mode: "cpu",
  threads: 1,
  ramMB: 0,
  durationSec: 60,
  thermalCutoffC: 90,
  startedAt: null,
  endedAt: null,
  elapsedSec: 0,
  peakTempC: null,
  currentTempC: null,
  peakCpuLoad: 0,
  minClockMHz: null,
  maxClockMHz: null,
  throttlingDetected: false,
  stoppedReason: null,
  verdict: null,
  samples: [],
  sensorSource: "Unavailable",
};

function findSensorHelperPath(): string | null {
  const candidates: string[] = [];
  const resourcesPath = (process as any).resourcesPath;
  if (typeof resourcesPath === "string") {
    candidates.push(path.join(resourcesPath, "native", "HardwareSensorHelper.exe"));
  }
  const distDir = process.env.TRUSTKEY_APP_DIST || path.join(process.cwd(), "dist");
  candidates.push(
    path.join(process.cwd(), "native", "dist", "HardwareSensorHelper.exe"),
    path.join(distDir, "native", "HardwareSensorHelper.exe"),
    path.join(process.cwd(), "native", "HardwareSensorHelper", "bin", "Release", "net472", "HardwareSensorHelper.exe")
  );
  return candidates.find((p) => fs.existsSync(p)) || null;
}

async function readNativeSensorHelper(): Promise<SensorSnapshot | null> {
  if (process.platform !== "win32") return null;
  const helperPath = findSensorHelperPath();
  if (!helperPath) return null;
  try {
    const r = await runFile(helperPath, ["--json"], 10000);
    const parsed = JSON.parse(r.stdout.trim());
    return {
      source: "LibreHardwareMonitor",
      requiresAdmin: Boolean(parsed.requiresAdmin),
      cpuTempC: typeof parsed.cpuTempC === "number" ? Math.round(parsed.cpuTempC * 10) / 10 : null,
      cpuCoreTemps: Array.isArray(parsed.cpuCoreTemps) ? parsed.cpuCoreTemps : [],
      cpuClockMHz: typeof parsed.cpuClockMHz === "number" ? Math.round(parsed.cpuClockMHz) : null,
      cpuLoadPercent: typeof parsed.cpuLoadPercent === "number" ? Math.round(parsed.cpuLoadPercent) : null,
      gpuName: parsed.gpuName || null,
      gpuTempC: typeof parsed.gpuTempC === "number" ? Math.round(parsed.gpuTempC * 10) / 10 : null,
      motherboardName: parsed.motherboardName || null,
      fans: Array.isArray(parsed.fans) ? parsed.fans : [],
      diskTemps: Array.isArray(parsed.diskTemps) ? parsed.diskTemps : [],
      note: parsed.note,
    };
  } catch {
    return null;
  }
}

async function readWmiThermalFallback(): Promise<SensorSnapshot> {
  if (process.platform !== "win32") {
    return {
      source: "Unavailable",
      cpuTempC: null,
      cpuCoreTemps: [],
      cpuClockMHz: (os.cpus()[0] && os.cpus()[0].speed) || null,
      cpuLoadPercent: computeNodeCpuLoad(),
      gpuName: null,
      gpuTempC: null,
      motherboardName: null,
      fans: [],
      diskTemps: [],
      note: "Hardware temperature sensors require Windows.",
    };
  }

  try {
    const ps = [
      "$temp=$null;",
      "try{",
      "  $zones=@(Get-WmiObject -Namespace root\\wmi -Class MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue);",
      "  $valid=@();foreach($z in $zones){if($z.CurrentTemperature -gt 2732 -and $z.CurrentTemperature -lt 4000){$valid += [math]::Round(($z.CurrentTemperature/10.0)-273.15,1)}};",
      "  if($valid.Count -gt 0){$temp=($valid|Measure-Object -Maximum).Maximum}",
      "}catch{};",
      "$cpu=Get-WmiObject -Class Win32_Processor|Select-Object -First 1;",
      "$gpu=Get-WmiObject -Class Win32_VideoController|Select-Object -First 1;",
      "$mb=Get-WmiObject -Class Win32_BaseBoard|Select-Object -First 1;",
      "$values=@($temp,$cpu.CurrentClockSpeed,$cpu.LoadPercentage,$gpu.Name,($mb.Manufacturer+' '+$mb.Product));",
      "foreach($v in $values){if($null -eq $v -or [string]$v -eq ''){$v='__EMPTY__'};[Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$v)))}",
    ].join("");
    const f = decodePowerShellValues((await runPowerShell(ps, 15000)).stdout, 5);
    const tempVal = f[0] ? Number(f[0]) : NaN;
    const clockVal = f[1] ? Number(f[1]) : NaN;
    const loadVal = f[2] ? Number(f[2]) : NaN;
    return {
      source: Number.isFinite(tempVal) ? "WMI" : "Unavailable",
      cpuTempC: Number.isFinite(tempVal) ? tempVal : null,
      cpuCoreTemps: [],
      cpuClockMHz: Number.isFinite(clockVal) ? clockVal : null,
      cpuLoadPercent: Number.isFinite(loadVal) ? loadVal : computeNodeCpuLoad(),
      gpuName: f[3] || null,
      gpuTempC: null,
      motherboardName: f[4]?.trim() || null,
      fans: [],
      diskTemps: [],
      note: Number.isFinite(tempVal)
        ? "Using Windows ACPI thermal zone fallback. Run elevated with HardwareSensorHelper for exact per-core temperatures."
        : "Windows WMI did not expose a CPU temperature sensor. Run as Administrator with the bundled HardwareSensorHelper.",
    };
  } catch {
    return {
      source: "Unavailable",
      cpuTempC: null,
      cpuCoreTemps: [],
      cpuClockMHz: null,
      cpuLoadPercent: computeNodeCpuLoad(),
      gpuName: null,
      gpuTempC: null,
      motherboardName: null,
      fans: [],
      diskTemps: [],
    };
  }
}

async function readSensors(): Promise<SensorSnapshot> {
  const native = await readNativeSensorHelper();
  if (native && (native.cpuTempC !== null || native.diskTemps.length > 0)) {
    return native;
  }
  const fallback = await readWmiThermalFallback();
  if (native && fallback.cpuTempC === null) {
    return { ...fallback, requiresAdmin: native.requiresAdmin, note: native.note || fallback.note };
  }
  return fallback;
}

function computeNodeCpuLoad(): number {
  const current = os.cpus();
  if (!prevCpuTimes || prevCpuTimes.length !== current.length) {
    prevCpuTimes = current;
    return 0;
  }
  let idleDiff = 0;
  let totalDiff = 0;
  for (let i = 0; i < current.length; i++) {
    const a = prevCpuTimes[i].times;
    const b = current[i].times;
    const aTotal = a.user + a.nice + a.sys + a.idle + a.irq;
    const bTotal = b.user + b.nice + b.sys + b.idle + b.irq;
    idleDiff += b.idle - a.idle;
    totalDiff += bTotal - aTotal;
  }
  prevCpuTimes = current;
  if (totalDiff <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
}

async function collectFullHardwareInfo() {
  const sensors = await readSensors();
  const totalMemBytes = os.totalmem();
  const freeMemBytes = os.freemem();
  const usedMemBytes = totalMemBytes - freeMemBytes;
  const cpus = os.cpus();

  if (process.platform !== "win32") {
    return {
      isWindows: false,
      isAdmin: false,
      sensorSource: sensors.source,
      sensorNote: sensors.note || "",
      cpu: {
        name: (cpus[0] && cpus[0].model) || "Unknown CPU",
        physicalCores: Math.max(1, Math.floor(cpus.length / 2)),
        logicalProcessors: cpus.length,
        baseClockMHz: (cpus[0] && cpus[0].speed) || 0,
        currentClockMHz: sensors.cpuClockMHz || (cpus[0] && cpus[0].speed) || 0,
        loadPercent: sensors.cpuLoadPercent || 0,
        tempC: sensors.cpuTempC,
        coreTemps: sensors.cpuCoreTemps,
      },
      ram: {
        totalGB: Math.round((totalMemBytes / 1073741824) * 10) / 10,
        usedGB: Math.round((usedMemBytes / 1073741824) * 10) / 10,
        freeGB: Math.round((freeMemBytes / 1073741824) * 10) / 10,
        usagePercent: totalMemBytes ? Math.round((usedMemBytes / totalMemBytes) * 100) : 0,
        modules: [] as RamModuleInfo[],
        memoryErrorsCount: 0,
      },
      disks: [] as DiskHealthInfo[],
      gpu: { name: sensors.gpuName || "Unavailable", tempC: sensors.gpuTempC },
      motherboard: sensors.motherboardName || "Unavailable",
      fans: sensors.fans,
    };
  }

  const admin = await isAdmin();
  const ps = [
    "function Emit([string]$tag,[object[]]$vals){$p=@($tag);foreach($v in $vals){if($null -eq $v -or [string]$v -eq ''){$v='__EMPTY__'};$p+=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$v))};[Console]::Out.WriteLine(($p -join '|'))};",
    "$c=Get-WmiObject -Class Win32_Processor|Select-Object -First 1;",
    "Emit 'CPU' @($c.Name,$c.NumberOfCores,$c.NumberOfLogicalProcessors,$c.MaxClockSpeed,$c.CurrentClockSpeed,$c.LoadPercentage,'','');",
    "$mems=@(Get-WmiObject -Class Win32_PhysicalMemory);",
    "foreach($m in $mems){Emit 'RAM' @($m.DeviceLocator,$m.Capacity,$m.Speed,$m.Manufacturer,$m.PartNumber,'','','')};",
    "$predMap=@{};",
    "try{foreach($p in @(Get-WmiObject -Namespace root\\wmi -Class MSStorageDriver_FailurePredictStatus -ErrorAction SilentlyContinue)){$predMap[$p.InstanceName]=$p.PredictFailure}}catch{};",
    "$smartTempMap=@{};$smartReallocMap=@{};$smartHoursMap=@{};",
    "try{",
    "  foreach($sd in @(Get-WmiObject -Namespace root\\wmi -Class MSStorageDriver_ATAPISmartData -ErrorAction SilentlyContinue)){",
    "    $vs=$sd.VendorSpecific;if($vs -and $vs.Length -ge 362){",
    "      for($i=2;$i -lt 362;$i+=12){",
    "        $id=$vs[$i];if($id -eq 0){continue};",
    "        $raw=[int]$vs[$i+5]+([int]$vs[$i+6]*256);",
    "        if($id -eq 194 -or $id -eq 190){if($vs[$i+5] -gt 5 -and $vs[$i+5] -lt 105){$smartTempMap[$sd.InstanceName]=[int]$vs[$i+5]}}",
    "        if($id -eq 5){$smartReallocMap[$sd.InstanceName]=$raw}",
    "        if($id -eq 9){$smartHoursMap[$sd.InstanceName]=$raw}",
    "      }",
    "    }",
    "  }",
    "}catch{};",
    "$relList=@();",
    "try{",
    "  if(Get-Command Get-PhysicalDisk -ErrorAction SilentlyContinue){",
    "    foreach($pd in @(Get-PhysicalDisk -ErrorAction SilentlyContinue)){",
    "      $rel=$null;try{$rel=$pd|Get-StorageReliabilityCounter -ErrorAction SilentlyContinue}catch{};",
    "      Emit 'PDISK' @($pd.FriendlyName,$pd.MediaType,$pd.HealthStatus,($rel.Temperature),($rel.Wear),($rel.ReadErrorsTotal),($rel.PowerOnHours),'')",
    "    }",
    "  }",
    "}catch{};",
    "$disks=@(Get-WmiObject -Class Win32_DiskDrive);",
    "foreach($d in $disks){",
    "  $pf='False';$dt='';$dr='';$dh='';",
    "  foreach($k in $predMap.Keys){if($d.PNPDeviceID -and $k -like ('*'+$d.PNPDeviceID.Split('\\')[1]+'*')){$pf=[string]$predMap[$k]}}",
    "  foreach($k in $smartTempMap.Keys){if($d.PNPDeviceID -and $k -like ('*'+$d.PNPDeviceID.Split('\\')[1]+'*')){$dt=[string]$smartTempMap[$k]}}",
    "  foreach($k in $smartReallocMap.Keys){if($d.PNPDeviceID -and $k -like ('*'+$d.PNPDeviceID.Split('\\')[1]+'*')){$dr=[string]$smartReallocMap[$k]}}",
    "  foreach($k in $smartHoursMap.Keys){if($d.PNPDeviceID -and $k -like ('*'+$d.PNPDeviceID.Split('\\')[1]+'*')){$dh=[string]$smartHoursMap[$k]}}",
    "  Emit 'DISK' @($d.Index,$d.Model,$d.InterfaceType,$d.Size,$d.Status,$pf,$dt,($dr+';'+$dh))",
    "};",
    "$memErr=0;try{$memErr=@(Get-EventLog -LogName System -Source 'Microsoft-Windows-MemoryDiagnostics-Results' -Newest 10 -ErrorAction SilentlyContinue|Where-Object{$_.EntryType -eq 'Error' -or $_.EntryType -eq 'Warning'}).Count}catch{};",
    "Emit 'META' @($memErr,'','','','','','','');",
  ].join("");

  const rawOut = (await runPowerShell(ps, 35000)).stdout;
  const rows = decodePowerShellRows(rawOut, 9);

  const cpuRow = rows.find((r) => r[0] === "CPU");
  const ramModules: RamModuleInfo[] = rows
    .filter((r) => r[0] === "RAM")
    .map((r) => ({
      slot: r[1] || "DIMM",
      capacityGB: Math.round((Number(r[2] || 0) / 1073741824) * 10) / 10,
      speedMHz: Number(r[3]) > 0 ? Number(r[3]) : null,
      manufacturer: (r[4] || "Unknown").trim(),
      partNumber: (r[5] || "").trim(),
    }));

  const pdiskRows = rows.filter((r) => r[0] === "PDISK");
  const disks: DiskHealthInfo[] = rows
    .filter((r) => r[0] === "DISK")
    .map((r, i) => {
      const model = r[2] || `Disk ${i}`;
      const matchPd = pdiskRows.find((p) => p[1] && model.toLowerCase().includes(p[1].toLowerCase().slice(0, 12)));
      const matchSensor = sensors.diskTemps.find((d) =>
        d.name && model.toLowerCase().includes(d.name.toLowerCase().slice(0, 10))
      );
      const pair = (r[8] || "").split(";");
      const realloc = pair[0] ? Number(pair[0]) : null;
      const wmiHours = pair[1] ? Number(pair[1]) : null;
      const pdTemp = matchPd && matchPd[4] ? Number(matchPd[4]) : null;
      const wmiTemp = r[7] ? Number(r[7]) : null;
      const tempC =
        (matchSensor && matchSensor.tempC !== null ? matchSensor.tempC : null) ??
        (pdTemp !== null && pdTemp > 0 ? pdTemp : null) ??
        (wmiTemp !== null && wmiTemp > 0 ? wmiTemp : null);
      const wearPercent =
        (matchSensor && matchSensor.wearPercent !== null ? matchSensor.wearPercent : null) ??
        (matchPd && matchPd[5] ? Number(matchPd[5]) : null);
      const readErrors = matchPd && matchPd[6] ? Number(matchPd[6]) : null;
      const powerOnHours = (matchPd && matchPd[7] ? Number(matchPd[7]) : null) ?? wmiHours;
      const predictFailure = (r[6] || "").toLowerCase() === "true";
      const status = (matchPd && matchPd[3]) || r[5] || "OK";
      const mediaType =
        (matchPd && matchPd[2]) ||
        (/nvme/i.test(model) ? "NVMe SSD" : /ssd/i.test(model) ? "SSD" : r[3] || "Disk");

      let healthStatus: "Healthy" | "Warning" | "Critical" = "Healthy";
      if (predictFailure || /unhealthy|pred fail|error/i.test(status) || (realloc !== null && realloc > 20)) {
        healthStatus = "Critical";
      } else if (
        /warning|degraded/i.test(status) ||
        (tempC !== null && tempC >= 55) ||
        (wearPercent !== null && wearPercent >= 80) ||
        (realloc !== null && realloc > 0)
      ) {
        healthStatus = "Warning";
      }

      return {
        index: Number(r[1]) || i,
        model,
        interfaceType: r[3] || "Unknown",
        mediaType,
        sizeGB: Math.round((Number(r[4] || 0) / 1073741824) * 10) / 10,
        status,
        predictFailure,
        tempC,
        wearPercent,
        readErrors,
        reallocatedSectors: realloc,
        powerOnHours,
        healthStatus,
      };
    });

  const metaRow = rows.find((r) => r[0] === "META");
  const memoryErrorsCount = metaRow ? Number(metaRow[1] || 0) : 0;

  const cpuInfo = {
    name: (cpuRow && cpuRow[1]) || (cpus[0] && cpus[0].model) || "Unknown CPU",
    physicalCores: Number((cpuRow && cpuRow[2]) || Math.max(1, Math.floor(cpus.length / 2))),
    logicalProcessors: Number((cpuRow && cpuRow[3]) || cpus.length),
    baseClockMHz: Number((cpuRow && cpuRow[4]) || (cpus[0] && cpus[0].speed) || 0),
    currentClockMHz: sensors.cpuClockMHz || Number((cpuRow && cpuRow[5]) || 0),
    loadPercent: sensors.cpuLoadPercent ?? Number((cpuRow && cpuRow[6]) || computeNodeCpuLoad()),
    tempC: sensors.cpuTempC,
    coreTemps: sensors.cpuCoreTemps,
  };

  const ramInfo = {
    totalGB: Math.round((totalMemBytes / 1073741824) * 10) / 10,
    usedGB: Math.round((usedMemBytes / 1073741824) * 10) / 10,
    freeGB: Math.round((freeMemBytes / 1073741824) * 10) / 10,
    usagePercent: totalMemBytes ? Math.round((usedMemBytes / totalMemBytes) * 100) : 0,
    modules: ramModules,
    memoryErrorsCount,
  };

  const worstDisk = disks.some((d) => d.healthStatus === "Critical")
    ? "Critical"
    : disks.some((d) => d.healthStatus === "Warning")
      ? "Warning"
      : "Healthy";

  updateDiagnosticReport({
    hardware: {
      timestamp: new Date().toISOString(),
      cpuName: cpuInfo.name,
      ramSummary: `${ramInfo.totalGB} GB (${ramInfo.usagePercent}% used, ${ramModules.length} module(s))`,
      maxCpuTempC: cpuInfo.tempC,
      diskHealthSummary: disks.length ? `${disks.length} drive(s) — ${worstDisk}` : "No disks reported",
      stressTestVerdict: stressState.verdict || undefined,
    },
  });

  return {
    isWindows: true,
    isAdmin: admin,
    sensorSource: sensors.source,
    sensorNote: sensors.note || "",
    requiresAdminForSensors: Boolean(sensors.requiresAdmin && !admin),
    cpu: cpuInfo,
    ram: ramInfo,
    disks,
    gpu: { name: sensors.gpuName || "Unavailable", tempC: sensors.gpuTempC },
    motherboard: sensors.motherboardName || "Unavailable",
    fans: sensors.fans,
  };
}

function stopStressInternal(reason: "completed" | "user_stopped" | "thermal_cutoff" | "error"): void {
  if (stressInterval) {
    clearInterval(stressInterval);
    stressInterval = null;
  }
  for (const w of stressWorkers) {
    try {
      void w.terminate();
    } catch {
      // ignore
    }
  }
  stressWorkers = [];
  stressRamBuffers = [];

  stressState.running = false;
  stressState.endedAt = new Date().toISOString();
  stressState.stoppedReason = reason;

  if (reason === "thermal_cutoff") {
    stressState.verdict = "thermal_cutoff";
  } else if (reason === "user_stopped") {
    stressState.verdict = "stopped";
  } else if (stressState.throttlingDetected) {
    stressState.verdict = "throttling";
  } else if (stressState.peakTempC !== null && stressState.peakTempC >= stressState.thermalCutoffC - 7) {
    stressState.verdict = "warning_hot";
  } else {
    stressState.verdict = "pass";
  }

  writeLogFile(
    new Date().toISOString().slice(0, 10) + "_hardware_stress.log",
    `Hardware Stress Test\nMode: ${stressState.mode}\nDuration: ${stressState.elapsedSec}s\nPeak CPU Load: ${stressState.peakCpuLoad}%\nPeak Temp: ${stressState.peakTempC ?? "N/A"}C\nThrottling: ${stressState.throttlingDetected}\nReason: ${reason}\nVerdict: ${stressState.verdict}`
  );

  updateDiagnosticReport({
    hardware: {
      timestamp: new Date().toISOString(),
      cpuName: (os.cpus()[0] && os.cpus()[0].model) || "CPU",
      ramSummary: `${(os.totalmem() / 1073741824).toFixed(1)} GB`,
      maxCpuTempC: stressState.peakTempC,
      diskHealthSummary: "See hardware check",
      stressTestVerdict: stressState.verdict,
    },
  });
}

export function registerHardwareRoutes(app: Express): void {
  app.get("/api/hardware/info", async (_req, res) => {
    try {
      const data = await collectFullHardwareInfo();
      res.json({ success: true, data });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  app.get("/api/hardware/stress/status", (_req, res) => {
    res.json({ success: true, data: stressState });
  });

  app.post("/api/hardware/stress/start", async (req, res) => {
    if (stressState.running) {
      return res.status(409).json({ success: false, error: "A stress test is already running." });
    }
    const mode = req.body?.mode === "ram" || req.body?.mode === "both" ? req.body.mode : "cpu";
    const maxThreads = Math.max(1, os.cpus().length);
    const reqThreads = Number(req.body?.threads || maxThreads);
    const threads = Math.max(1, Math.min(maxThreads, Math.round(reqThreads)));
    const reqDuration = Number(req.body?.durationSec || 60);
    const durationSec = Math.max(15, Math.min(300, Math.round(reqDuration)));
    const settings = loadSettings();
    const reqCutoff = Number(req.body?.thermalCutoffC || settings.thermalCutoffC);
    const thermalCutoffC = Math.max(65, Math.min(100, Math.round(reqCutoff)));

    const freeMB = Math.floor(os.freemem() / (1024 * 1024));
    const maxSafeRamMB = Math.max(128, Math.min(2048, Math.floor(freeMB * 0.45)));
    const ramMB =
      mode === "ram" || mode === "both"
        ? Math.max(128, Math.min(maxSafeRamMB, Math.round(Number(req.body?.ramMB || 512))))
        : 0;

    stressState.running = true;
    stressState.mode = mode;
    stressState.threads = mode === "ram" ? 0 : threads;
    stressState.ramMB = ramMB;
    stressState.durationSec = durationSec;
    stressState.thermalCutoffC = thermalCutoffC;
    stressState.startedAt = new Date().toISOString();
    stressState.endedAt = null;
    stressState.elapsedSec = 0;
    stressState.peakTempC = null;
    stressState.currentTempC = null;
    stressState.peakCpuLoad = 0;
    stressState.minClockMHz = null;
    stressState.maxClockMHz = null;
    stressState.throttlingDetected = false;
    stressState.stoppedReason = null;
    stressState.verdict = "running";
    stressState.samples = [];

    const startMs = Date.now();
    prevCpuTimes = os.cpus();

    // Allocate & touch RAM blocks if testing memory
    if (ramMB > 0) {
      try {
        const chunkMB = 64;
        let allocated = 0;
        while (allocated < ramMB) {
          const size = Math.min(chunkMB, ramMB - allocated) * 1024 * 1024;
          const buf = Buffer.allocUnsafe(size);
          for (let offset = 0; offset < size; offset += 4096) {
            buf[offset] = (offset ^ 0xaa) & 0xff;
          }
          stressRamBuffers.push(buf);
          allocated += Math.min(chunkMB, ramMB - allocated);
        }
      } catch (err) {
        stopStressInternal("error");
        return res.status(500).json({ success: false, error: "Could not allocate requested test RAM: " + String(err) });
      }
    }

    // Spawn CPU worker threads (eval: true works inside Electron .asar and Node 12.22+)
    if (mode === "cpu" || mode === "both") {
      const workerCode = `
        let x = 1.0001;
        while (true) {
          for (let i = 0; i < 500000; i++) {
            x = Math.sin(x) * Math.cos(x) + Math.sqrt(Math.abs(x) + 1.234567);
          }
        }
      `;
      for (let i = 0; i < threads; i++) {
        const worker = new Worker(workerCode, { eval: true });
        worker.on("error", () => {
          // Handled on cleanup
        });
        stressWorkers.push(worker);
      }
    }

    const baseClock = (os.cpus()[0] && os.cpus()[0].speed) || 0;

    stressInterval = setInterval(async () => {
      if (!stressState.running || stressPollBusy) return;
      stressPollBusy = true;
      try {
        const elapsedSec = Math.round((Date.now() - startMs) / 1000);
        const sensors = await readSensors();
        stressState.sensorSource = sensors.source;
        const cpuLoad = sensors.cpuLoadPercent ?? computeNodeCpuLoad();
        const ramUsage = Math.round((1 - os.freemem() / os.totalmem()) * 100);
        const tempC = sensors.cpuTempC;
        const clockMHz = sensors.cpuClockMHz;

        stressState.elapsedSec = elapsedSec;
        stressState.currentTempC = tempC;
        if (cpuLoad > stressState.peakCpuLoad) stressState.peakCpuLoad = cpuLoad;
        if (tempC !== null && (stressState.peakTempC === null || tempC > stressState.peakTempC)) {
          stressState.peakTempC = tempC;
        }
        if (clockMHz !== null && clockMHz > 0) {
          if (stressState.maxClockMHz === null || clockMHz > stressState.maxClockMHz) {
            stressState.maxClockMHz = clockMHz;
          }
          if (stressState.minClockMHz === null || clockMHz < stressState.minClockMHz) {
            stressState.minClockMHz = clockMHz;
          }
          // Detect thermal throttling if clock drops >25% below observed peak/base under heavy load
          const refClock = Math.max(baseClock, stressState.maxClockMHz || 0);
          if (elapsedSec >= 10 && refClock > 1200 && cpuLoad >= 75 && clockMHz < refClock * 0.72) {
            stressState.throttlingDetected = true;
          }
        }

        stressState.samples.push({
          elapsedSec,
          cpuLoadPercent: cpuLoad,
          cpuTempC: tempC,
          cpuClockMHz: clockMHz,
          ramUsagePercent: ramUsage,
        });
        if (stressState.samples.length > 240) {
          stressState.samples = stressState.samples.slice(-240);
        }

        if (tempC !== null && tempC >= stressState.thermalCutoffC) {
          stopStressInternal("thermal_cutoff");
          return;
        }
        if (elapsedSec >= stressState.durationSec) {
          stopStressInternal("completed");
        }
      } finally {
        stressPollBusy = false;
      }
    }, 1500);

    res.json({ success: true, data: stressState });
  });

  app.post("/api/hardware/stress/stop", (_req, res) => {
    if (stressState.running) {
      stopStressInternal("user_stopped");
    }
    res.json({ success: true, data: stressState });
  });

  app.post("/api/hardware/memory-diagnostic", async (_req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Windows Memory Diagnostic requires a Windows host." });
    }
    try {
      await runPowerShell("Start-Process -FilePath 'mdsched.exe'", 15000);
      res.json({ success: true, message: "Windows Memory Diagnostic launched." });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });
}
