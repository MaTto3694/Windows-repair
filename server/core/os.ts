import fs from "fs";
import net from "net";
import os from "os";
import path from "path";
import { decodePowerShellValues, psQuote, runFile, runPowerShell } from "./exec";
import { updateDiagnosticReport } from "./logs";

export type WindowsGeneration = "win7" | "win8" | "win10" | "win11" | "non-windows";

export function windowsRoot(): string {
  return process.env.SystemRoot || process.env.windir || "C:\\Windows";
}

export function cscriptPath(): string {
  return path.win32.join(windowsRoot(), "System32", "cscript.exe");
}

export function getWindowsGeneration(): WindowsGeneration {
  if (process.platform !== "win32") return "non-windows";
  const release = os.release(); // e.g. 6.1.7601 (Win7), 6.2/6.3 (Win8/8.1), 10.0.19045 (Win10), 10.0.22621 (Win11)
  if (release.startsWith("6.1")) return "win7";
  if (release.startsWith("6.2") || release.startsWith("6.3")) return "win8";
  const parts = release.split(".");
  const build = Number(parts[2] || 0);
  if (release.startsWith("10.0") && build >= 22000) return "win11";
  return "win10";
}

export function supportsOnlineDismRepair(): boolean {
  const gen = getWindowsGeneration();
  return gen === "win8" || gen === "win10" || gen === "win11";
}

export function supportsChkdskOnlineScan(): boolean {
  const gen = getWindowsGeneration();
  return gen === "win8" || gen === "win10" || gen === "win11";
}

export async function isAdmin(): Promise<boolean> {
  if (process.platform !== "win32") return false;
  try {
    const r = await runPowerShell(
      "$p=[Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent();$p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)",
      15000
    );
    return r.stdout.trim().toLowerCase() === "true";
  } catch {
    return false;
  }
}

function tcpProbe(host: string, port: number, timeoutMs = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
    socket.connect(port, host);
  });
}

/**
 * Reliable internet check using TCP reachability (HTTPS/DNS ports) rather than blocked ICMP ping.
 */
export async function checkInternetStatus(): Promise<"Connected" | "Limited" | "Offline"> {
  const [cloudflare, google, msft] = await Promise.all([
    tcpProbe("1.1.1.1", 443, 2500),
    tcpProbe("8.8.8.8", 53, 2500),
    tcpProbe("www.msftconnecttest.com", 80, 3000),
  ]);
  if (msft || (cloudflare && google)) return "Connected";
  if (cloudflare || google) return "Limited";
  return "Offline";
}

export async function collectSystemInfo() {
  const internetStatus = await checkInternetStatus();
  const winGen = getWindowsGeneration();

  if (process.platform !== "win32") {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const data = {
      platform: process.platform,
      isWindows: false,
      windowsGeneration: winGen,
      computerName: os.hostname(),
      osVersion: `${os.type()} ${os.release()}`,
      buildNumber: os.release(),
      architecture: process.arch,
      processor: (os.cpus()[0] && os.cpus()[0].model) || "Unknown",
      totalRam: (totalMem / 1073741824).toFixed(1) + " GB",
      availableRam: (freeMem / 1073741824).toFixed(1) + " GB",
      ramUsagePercent: totalMem ? Math.round((1 - freeMem / totalMem) * 100) : 0,
      diskInfo: {
        driveLetter: "N/A",
        totalSpace: "Unavailable",
        freeSpace: "Unavailable",
        usagePercent: 0,
        status: "Non-Windows",
      },
      isAdmin: false,
      internetStatus,
      lastScan: new Date().toISOString(),
      systemHealth: "Warning" as const,
      defenderStatus: {
        realTimeProtection: false,
        antivirusEnabled: false,
        signatureVersion: "Unavailable",
        lastUpdate: "Unavailable",
      },
    };
    updateDiagnosticReport({
      computerName: data.computerName,
      windowsVersion: data.osVersion,
      buildNumber: data.buildNumber,
      architecture: data.architecture,
      isAdmin: false,
    });
    return data;
  }

  const ps = [
    "$os=Get-WmiObject -Class Win32_OperatingSystem;",
    "$cpu=Get-WmiObject -Class Win32_Processor|Select-Object -First 1;",
    "$v=Get-WmiObject -Class Win32_LogicalDisk|Where-Object{$_.DeviceID -eq 'C:'}|Select-Object -First 1;",
    "$diskHealth='OK';",
    "try{",
    "  $phys=Get-WmiObject -Class Win32_DiskDrive|Select-Object -First 1;",
    "  if($phys -and $phys.Status){$diskHealth=[string]$phys.Status}",
    "  $fail=Get-WmiObject -Namespace root\\wmi -Class MSStorageDriver_FailurePredictStatus -ErrorAction SilentlyContinue|Where-Object{$_.PredictFailure -eq $true}|Select-Object -First 1;",
    "  if($fail){$diskHealth='Predict Failure'}",
    "}catch{};",
    "$m=$null;if(Get-Command Get-MpComputerStatus -ErrorAction SilentlyContinue){$m=Get-MpComputerStatus -ErrorAction SilentlyContinue};",
    "$ram=[math]::Round($os.TotalVisibleMemorySize/1MB,1);",
    "$free=[math]::Round($os.FreePhysicalMemory/1MB,1);",
    "$disk=0;$dfree=0;if($v){$disk=[math]::Round($v.Size/1GB,1);$dfree=[math]::Round($v.FreeSpace/1GB,1)};",
    "$rt=$false;$av=$false;$sig='Unavailable';$updated='Unavailable';",
    "if($m){$rt=$m.RealTimeProtectionEnabled;$av=$m.AntivirusEnabled;if($m.AMProductVersion){$sig=$m.AMProductVersion};if($m.AntivirusSignatureLastUpdated){$updated=$m.AntivirusSignatureLastUpdated.ToString('o')}}",
    "$values=@($env:COMPUTERNAME,$os.Caption,$os.BuildNumber,$os.OSArchitecture,$cpu.Name,$ram,$free,$disk,$dfree,$diskHealth,$rt,$av,$sig,$updated);",
    "foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};[Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value)))}",
  ].join("");

  const fields = decodePowerShellValues((await runPowerShell(ps, 30000)).stdout, 14);
  const ram = Number(fields[5] || 0);
  const free = Number(fields[6] || 0);
  const disk = Number(fields[7] || 0);
  const dfree = Number(fields[8] || 0);
  const diskHealth = fields[9] || "OK";
  const rt = fields[10].toLowerCase() === "true";
  const av = fields[11].toLowerCase() === "true";
  const admin = await isAdmin();

  const diskUsage = disk ? Math.round((1 - dfree / disk) * 100) : 0;
  const diskHealthy = !/fail|degraded|error/i.test(diskHealth) && diskUsage < 95;
  const securityOk = winGen === "win7" ? true : (rt || av);
  const systemHealth = diskHealthy && securityOk && internetStatus !== "Offline" ? "Healthy" : "Warning";

  const data = {
    platform: "win32",
    isWindows: true,
    windowsGeneration: winGen,
    computerName: fields[0] || os.hostname(),
    osVersion: fields[1] || "Windows",
    buildNumber: String(fields[2] || ""),
    architecture: fields[3] || process.arch,
    processor: fields[4] || "Unknown",
    totalRam: ram.toFixed(1) + " GB",
    availableRam: free.toFixed(1) + " GB",
    ramUsagePercent: ram ? Math.round((1 - free / ram) * 100) : 0,
    diskInfo: {
      driveLetter: "C:",
      totalSpace: disk.toFixed(1) + " GB",
      freeSpace: dfree.toFixed(1) + " GB",
      usagePercent: diskUsage,
      status: diskHealth,
    },
    isAdmin: admin,
    internetStatus,
    lastScan: new Date().toISOString(),
    systemHealth,
    defenderStatus: {
      realTimeProtection: rt,
      antivirusEnabled: av,
      signatureVersion: fields[12] || "Unavailable",
      lastUpdate: fields[13] || "Unavailable",
    },
  };

  updateDiagnosticReport({
    computerName: data.computerName,
    windowsVersion: data.osVersion,
    buildNumber: data.buildNumber,
    architecture: data.architecture,
    isAdmin: admin,
  });

  return data;
}

export async function elevateCurrentProcess(): Promise<{ alreadyAdmin?: boolean; relaunching?: boolean }> {
  if (process.platform !== "win32") throw new Error("Elevation is supported on Windows only.");
  if (await isAdmin()) return { alreadyAdmin: true };

  if (process.versions.electron && typeof (global as any).__trustKeyPrepareElevation === "function") {
    (global as any).__trustKeyPrepareElevation();
  }
  try {
    const executable = psQuote(process.execPath);
    // Preserve app path argument in Electron dev mode (e.g. `electron .`)
    const rawArgs = process.versions.electron
      ? process.defaultApp
        ? [...process.argv.slice(1), "--relaunch-as-admin"]
        : ["--relaunch-as-admin"]
      : process.argv.slice(1);
    const argsList = rawArgs.map(psQuote).join(",");
    const wd = psQuote(process.cwd());
    const script = `$exe=${executable};$a=@(${argsList});$wd=${wd};Start-Process -FilePath $exe -ArgumentList $a -WorkingDirectory $wd -Verb RunAs`;
    await runPowerShell(script, 30000);
    return { relaunching: true };
  } catch (err) {
    if (process.versions.electron && typeof (global as any).__trustKeyRestoreSingleInstanceLock === "function") {
      (global as any).__trustKeyRestoreSingleInstanceLock();
    }
    throw err;
  }
}

export async function scheduleWindowsRestart(): Promise<void> {
  if (process.platform !== "win32") throw new Error("Windows only.");
  if (!(await isAdmin())) throw new Error("Administrator privileges are required.");
  await runFile("shutdown.exe", ["/r", "/t", "5", "/d", "p:0:0", "/c", "Trust Key Windows Repair restart"], 15000);
}

export function findMpCmdRunPath(): string | null {
  const candidates: string[] = [];
  const programData = process.env.ProgramData || "C:\\ProgramData";
  const platformDir = path.win32.join(programData, "Microsoft", "Windows Defender", "Platform");
  try {
    if (fs.existsSync(platformDir)) {
      const versions = fs.readdirSync(platformDir).sort().reverse();
      for (const ver of versions) {
        candidates.push(path.win32.join(platformDir, ver, "MpCmdRun.exe"));
      }
    }
  } catch {
    // ignore
  }
  candidates.push(
    path.win32.join(process.env.ProgramFiles || "C:\\Program Files", "Windows Defender", "MpCmdRun.exe"),
    "C:\\Program Files\\Windows Defender\\MpCmdRun.exe"
  );
  return candidates.find((p) => fs.existsSync(p)) || null;
}
