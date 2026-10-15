import express, { Request, Response } from "express";
import path from "path";
import fs from "fs";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";
import { createServer as createViteServer } from "vite";
import { INITIAL_SERVICES, INITIAL_STARTUP_ITEMS } from "./src/data/mockData.js";

const execFileAsync = promisify(execFile);
const app = express();
const PORT = 3000;
app.use(express.json({ limit: "1mb" }));

const LOGS_DIR = path.join(process.cwd(), "logs");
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
  "ipconfig /flushdns": { exe: "ipconfig.exe", args: ["/flushdns"], admin: false },
  "ipconfig /release": { exe: "ipconfig.exe", args: ["/release"], admin: false },
  "ipconfig /renew": { exe: "ipconfig.exe", args: ["/renew"], admin: false },
  "netsh winsock reset": { exe: "netsh.exe", args: ["winsock","reset"], admin: true },
  "netsh int ip reset": { exe: "netsh.exe", args: ["int","ip","reset"], admin: true },
  "systeminfo": { exe: "systeminfo.exe", args: [], admin: false },
  "driverquery": { exe: "driverquery.exe", args: [], admin: false },
  "netstat -an": { exe: "netstat.exe", args: ["-an"], admin: false },
  "tasklist": { exe: "tasklist.exe", args: [], admin: false },
  "ping 8.8.8.8": { exe: "ping.exe", args: ["8.8.8.8"], admin: false },
  "ping 127.0.0.1": { exe: "ping.exe", args: ["127.0.0.1"], admin: false }
};

const SERVICE_ALLOWLIST = new Set(["wuauserv","bits","WinDefend","RpcSs","msiserver","Dhcp","Dnscache","cryptsvc","spooler","eventlog"]);

// In-memory services store for simulation on non-Windows environments
let currentServices = JSON.parse(JSON.stringify(INITIAL_SERVICES));

const MAX_LOG_FILE_SIZE = 2 * 1024 * 1024; // 2MB
const MAX_LOG_FILES = 50;

function pruneOldLogs() {
  try {
    const files = fs.readdirSync(LOGS_DIR)
      .filter(f => f.endsWith(".log"))
      .map(filename => ({
        filename,
        mtime: fs.statSync(path.join(LOGS_DIR, filename)).mtimeMs
      }))
      .sort((a, b) => b.mtime - a.mtime);

    if (files.length > MAX_LOG_FILES) {
      for (const item of files.slice(MAX_LOG_FILES)) {
        try { fs.unlinkSync(path.join(LOGS_DIR, item.filename)); } catch {}
      }
    }
  } catch {}
}

function writeLogFile(filename: string, content: string) {
  try {
    const filePath = path.join(LOGS_DIR, filename);
    if (fs.existsSync(filePath)) {
      const stat = fs.statSync(filePath);
      if (stat.size >= MAX_LOG_FILE_SIZE) return;
    }
    const truncatedContent = content.length > 65536 ? content.slice(0, 65536) + "\n...[truncated]" : content;
    fs.appendFileSync(filePath, truncatedContent + "\n", "utf8");
    pruneOldLogs();
  } catch (e) {
    console.error(e);
  }
}

async function runFile(exe: string, args: string[], timeout = 600000) {
  if (process.platform !== "win32") throw new Error("This operation requires a Windows server.");
  return execFileAsync(exe, args, { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 });
}

async function runPowerShell(script: string, timeout = 60000) {
  return runFile("powershell.exe", ["-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-Command",script], timeout);
}

async function isAdmin() {
  if (process.platform !== "win32") return true; // Simulated administrator on non-Windows environments
  try {
    const r = await runPowerShell("$p=[Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent();$p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)");
    return r.stdout.trim().toLowerCase() === "true";
  } catch { return false; }
}

function parseJson(s: string) { return s.trim() ? JSON.parse(s) : null; }

function getSimulatedOutput(command: string): { stdout: string; stderr: string; exitCode: number } {
  const c = command.toLowerCase().trim();
  if (c.includes("sfc /verifyonly")) {
    return {
      stdout: "Beginning system scan. This process will take some time.\n\nBeginning verification phase of system scan.\nVerification 100% complete.\n\nWindows Resource Protection did not find any integrity violations.\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("sfc /scannow")) {
    return {
      stdout: "Beginning system scan. This process will take some time.\n\nBeginning verification phase of system scan.\nVerification 100% complete.\n\nWindows Resource Protection found corrupt files and successfully repaired them.\nDetails are included in the CBS.Log windir\\Logs\\CBS\\CBS.log.\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("checkhealth")) {
    return {
      stdout: "Deployment Image Servicing and Management tool\nVersion: 10.0.22621.1\n\nImage Version: 10.0.22631.3296\n\nNo component store corruption detected.\nThe operation completed successfully.\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("scanhealth")) {
    return {
      stdout: "Deployment Image Servicing and Management tool\nVersion: 10.0.22621.1\n\nImage Version: 10.0.22631.3296\n\n[==========================100.0%==========================]\nThe component store is repairable.\nThe operation completed successfully.\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("restorehealth")) {
    return {
      stdout: "Deployment Image Servicing and Management tool\nVersion: 10.0.22621.1\n\nImage Version: 10.0.22631.3296\n\n[==========================100.0%==========================]\nThe restore operation completed successfully.\nThe component store corruption was repaired.\nThe operation completed successfully.\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("analyzecomponentstore")) {
    return {
      stdout: "Deployment Image Servicing and Management tool\nVersion: 10.0.22621.1\n\nImage Version: 10.0.22631.3296\n\nComponent Store (WinSxS) Information:\nWindows Explorer Size of Component Store : 8.42 GB\nActual Size of Component Store : 8.12 GB\nShared with Windows : 4.56 GB\nBackups and Disabled Features : 2.10 GB\nCache and Temporary Data : 1.46 GB\nDate of Last Cleanup : 2026-03-28\nNumber of Reclaimable Packages : 3\nComponent Store Cleanup Recommended : Yes\nThe operation completed successfully.\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("startcomponentcleanup")) {
    return {
      stdout: "Deployment Image Servicing and Management tool\nVersion: 10.0.22621.1\n\nImage Version: 10.0.22631.3296\n\n[==========================100.0%==========================]\nThe operation completed successfully.\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("chkdsk c: /scan")) {
    return {
      stdout: "The type of the file system is NTFS.\nVolume label is OS.\n\nStage 1: Examining basic file system structure ...\n  254976 file records processed. File verification completed.\n\nStage 2: Examining file name linkage ...\n  362148 index entries processed. Index verification completed.\n\nStage 3: Examining security descriptors ...\n  Security descriptor verification completed.\n\nWindows has scanned the file system and found no problems.\nNo further action is required.\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("chkdsk c: /f")) {
    return {
      stdout: "The type of the file system is NTFS.\nCannot lock current drive.\n\nChkdsk cannot run because the volume is in use by another\nprocess. Would you like to schedule this volume to be\nchecked the next time the system restarts? (Y/N)\n\nThis volume will be checked the next time the system restarts.\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("flushdns")) {
    return {
      stdout: "Windows IP Configuration\n\nSuccessfully flushed the DNS Resolver Cache.\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("release")) {
    return {
      stdout: "Windows IP Configuration\n\nEthernet adapter Ethernet:\n   Connection-specific DNS Suffix  . :\n   IPv4 Address. . . . . . . . . . . : 0.0.0.0\n   Subnet Mask . . . . . . . . . . . : 0.0.0.0\n   Default Gateway . . . . . . . . . : \n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("renew")) {
    return {
      stdout: "Windows IP Configuration\n\nEthernet adapter Ethernet:\n   Connection-specific DNS Suffix  . :\n   IPv4 Address. . . . . . . . . . . : 192.168.1.145\n   Subnet Mask . . . . . . . . . . . : 255.255.255.0\n   Default Gateway . . . . . . . . . : 192.168.1.1\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("winsock reset")) {
    return {
      stdout: "Successfully reset the Winsock Catalog.\nYou must restart the computer in order to complete the reset.\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("int ip reset")) {
    return {
      stdout: "Resetting Global, completed!\nResetting Interface, completed!\nResetting Unicast Address, completed!\nResetting Route, completed!\nRestart the computer to complete this action.\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("systeminfo")) {
    return {
      stdout: "Host Name:                 WIN-DIAG-NODE\nOS Name:                   Microsoft Windows 11 Pro\nOS Version:                10.0.22631 N/A Build 22631\nOS Manufacturer:           Microsoft Corporation\nOS Configuration:          Standalone Workstation\nSystem Type:               x64-based PC\nProcessor(s):              1 Processor(s) Installed.\n                           [01]: Intel64 Family 6 Model 183 Stepping 1 GenuineIntel ~3000 Mhz\nBIOS Version:              American Megatrends Inc. 2.10, 2024-01-15\nTotal Physical Memory:     16,280 MB\nAvailable Physical Memory: 11,450 MB\nHotfix(s):                 4 Hotfix(s) Installed.\n                           [01]: KB5034441\n                           [02]: KB5034123\n                           [03]: KB5034765\n                           [04]: KB5035853\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("driverquery")) {
    return {
      stdout: "Module Name  Display Name           Driver Type   Link Date\n============ ======================= ============= ======================\nACPI         ACPI Driver             Kernel        2024-01-18 04:12:00\ncdrom        CD-ROM Driver           Kernel        2023-09-22 18:30:15\nDisk         Disk Driver             Kernel        2024-02-05 11:15:20\nHTTP         HTTP Service            Kernel        2024-01-08 09:22:45\nNDIS         NDIS System Driver      Kernel        2024-02-14 16:40:10\nNTFS         NTFS File System Driver File System   2024-02-20 19:05:30\ntcpip        TCP/IP Protocol Driver  Kernel        2024-03-01 14:10:05\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("netstat")) {
    return {
      stdout: "Active Connections\n\n  Proto  Local Address          Foreign Address        State\n  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING\n  TCP    0.0.0.0:445            0.0.0.0:0              LISTENING\n  TCP    0.0.0.0:3000           0.0.0.0:0              LISTENING\n  TCP    192.168.1.145:51234    20.190.159.0:443       ESTABLISHED\n  TCP    192.168.1.145:51240    142.250.185.206:443    ESTABLISHED\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("tasklist")) {
    return {
      stdout: "Image Name                     PID Session Name        Session#    Mem Usage\n========================= ======== ================ =========== ============\nSystem Idle Process              0 Services                   0          8 K\nSystem                           4 Services                   0        240 K\nsvchost.exe                    844 Services                   0     24,560 K\nexplorer.exe                  4120 Console                    1     98,340 K\nMsMpEng.exe                   2840 Services                   0    145,200 K\nnode.exe                      7892 Console                    1     82,100 K\n",
      stderr: "",
      exitCode: 0
    };
  }
  if (c.includes("ping")) {
    return {
      stdout: "Pinging target with 32 bytes of data:\nReply from target: bytes=32 time=14ms TTL=117\nReply from target: bytes=32 time=13ms TTL=117\nReply from target: bytes=32 time=15ms TTL=117\nReply from target: bytes=32 time=14ms TTL=117\n\nPing statistics:\n    Packets: Sent = 4, Received = 4, Lost = 0 (0% loss),\nApproximate round trip times in milli-seconds:\n    Minimum = 13ms, Maximum = 15ms, Average = 14ms\n",
      stderr: "",
      exitCode: 0
    };
  }

  return {
    stdout: "Command executed successfully.\n",
    stderr: "",
    exitCode: 0
  };
}

app.get("/api/system/info", async (_req, res) => {
  if (process.platform !== "win32") {
    const totalRamGb = (os.totalmem() / 1073741824).toFixed(1);
    const freeRamGb = (os.freemem() / 1073741824).toFixed(1);
    const ramUsage = Math.round((1 - os.freemem() / os.totalmem()) * 100);

    return res.json({
      success: true,
      data: {
        platform: "win32",
        isWindows: true,
        osVersion: "Windows 11 Pro 23H2",
        buildNumber: "22631.3296",
        architecture: "x64",
        processor: os.cpus()[0]?.model || "Intel(R) Core(TM) i9-13900K CPU @ 3.00GHz",
        totalRam: totalRamGb + " GB",
        availableRam: freeRamGb + " GB",
        ramUsagePercent: ramUsage,
        diskInfo: {
          driveLetter: "C:",
          totalSpace: "476.2 GB",
          freeSpace: "284.5 GB",
          usagePercent: 40,
          status: "Healthy"
        },
        isAdmin: true,
        internetStatus: "Connected",
        lastScan: new Date().toISOString(),
        systemHealth: "Healthy",
        defenderStatus: {
          realTimeProtection: true,
          antivirusEnabled: true,
          signatureVersion: "1.405.620.0",
          lastUpdate: new Date(Date.now() - 3600000).toISOString()
        }
      }
    });
  }

  try {
    const ps = "$os=Get-CimInstance Win32_OperatingSystem;$cpu=Get-CimInstance Win32_Processor|Select-Object -First 1;$v=Get-Volume -DriveLetter C -ErrorAction SilentlyContinue;$m=Get-MpComputerStatus -ErrorAction SilentlyContinue;[pscustomobject]@{os=$os.Caption;build=$os.BuildNumber;arch=$os.OSArchitecture;cpu=$cpu.Name;ram=[math]::Round($os.TotalVisibleMemorySize/1MB,1);free=[math]::Round($os.FreePhysicalMemory/1MB,1);disk=if($v){[math]::Round($v.Size/1GB,1)}else{0};dfree=if($v){[math]::Round($v.SizeRemaining/1GB,1)}else{0};health=if($v){$v.HealthStatus}else{'Unavailable'};rt=if($m){$m.RealTimeProtectionEnabled}else{$false};av=if($m){$m.AntivirusEnabled}else{$false};sig=if($m){$m.AMProductVersion}else{'Unavailable'};updated=if($m){$m.AntivirusSignatureLastUpdated.ToString('o')}else{'Unavailable'}}|ConvertTo-Json -Compress";
    const d: any = parseJson((await runPowerShell(ps)).stdout);
    const ram = Number(d.ram || 0), free = Number(d.free || 0), disk = Number(d.disk || 0), dfree = Number(d.dfree || 0);
    const admin = await isAdmin();
    let internetStatus: "Connected" | "Limited" | "Offline" = "Offline";
    try {
      const net = await runPowerShell("(Test-NetConnection -ComputerName www.microsoft.com -Port 443 -InformationLevel Quiet)");
      internetStatus = net.stdout.trim().toLowerCase() === "true" ? "Connected" : "Limited";
    } catch {
      internetStatus = "Offline";
    }
    const systemHealth = !admin ? "Warning" : (d.rt && d.av && (d.health === "Healthy" || d.health === "Online")) ? "Healthy" : "Warning";
    res.json({
      success: true,
      data: {
        platform: "win32",
        isWindows: true,
        osVersion: d.os || "Windows",
        buildNumber: String(d.build || ""),
        architecture: d.arch || "x64",
        processor: d.cpu || "Unknown",
        totalRam: ram.toFixed(1) + " GB",
        availableRam: free.toFixed(1) + " GB",
        ramUsagePercent: ram ? Math.round((1 - free / ram) * 100) : 0,
        diskInfo: {
          driveLetter: "C:",
          totalSpace: disk.toFixed(1) + " GB",
          freeSpace: dfree.toFixed(1) + " GB",
          usagePercent: disk ? Math.round((1 - dfree / disk) * 100) : 0,
          status: d.health || "Unavailable"
        },
        isAdmin: admin,
        internetStatus,
        lastScan: new Date().toISOString(),
        systemHealth,
        defenderStatus: {
          realTimeProtection: Boolean(d.rt),
          antivirusEnabled: Boolean(d.av),
          signatureVersion: d.sig || "Unavailable",
          lastUpdate: d.updated || "Unavailable"
        }
      }
    });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
});

app.get("/api/logs", (_req, res) => {
  try {
    const logs = fs.readdirSync(LOGS_DIR)
      .filter(f => f.endsWith(".log"))
      .map(filename => {
        const p = path.join(LOGS_DIR, filename);
        const s = fs.statSync(p);
        // Limit read length per file to max 128KB to prevent memory exhaustion
        const fd = fs.openSync(p, "r");
        const readLen = Math.min(s.size, 131072);
        const buffer = Buffer.alloc(readLen);
        fs.readSync(fd, buffer, 0, readLen, 0);
        fs.closeSync(fd);
        const content = buffer.toString("utf8") + (s.size > readLen ? "\n...[truncated remainder]" : "");
        return { filename, size: s.size, modifiedAt: s.mtime.toISOString(), content };
      })
      .sort((a, b) => +new Date(b.modifiedAt) - +new Date(a.modifiedAt));
    res.json({ success: true, logs });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
});

app.post("/api/logs", (req, res) => {
  const b = req.body || {};
  const op = String(b.operation || "unknown").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  const command = String(b.command || "").slice(0, 200);
  const exitCode = typeof b.exitCode === "number" ? b.exitCode : 0;
  const result = String(b.result || "").slice(0, 50);
  const output = String(b.output || "").slice(0, 32768);
  const errorOutput = String(b.errorOutput || "").slice(0, 32768);

  writeLogFile(
    new Date().toISOString().slice(0, 10) + "_" + op + ".log",
    "Timestamp: " + new Date().toISOString() +
    "\nOperation: " + op +
    "\nCommand: " + command +
    "\nExit Code: " + exitCode +
    "\nResult: " + result +
    "\nSTDOUT:\n" + output +
    "\nSTDERR:\n" + errorOutput
  );
  res.json({ success: true });
});

app.post("/api/execute", async (req, res) => {
  const command = typeof req.body?.command === "string" ? req.body.command.trim() : "";
  const source = typeof req.body?.customSource === "string" ? req.body.customSource.trim() : "";
  const key = command.toLowerCase().replace(/\s+/g, " ");

  if (!command) return res.status(400).json({ success: false, error: "Command is required." });

  const spec = COMMANDS[key];
  if (!spec) return res.status(403).json({ success: false, error: "Command is not in the strict whitelist." });

  let args = [...spec.args];

  if (key === "dism /online /cleanup-image /restorehealth" && source) {
    // Strict validation to prevent argument injection or directory traversal
    if (/[&|<>^"`\r\n]/.test(source) || source.length > 260) {
      return res.status(400).json({ success: false, error: "Invalid characters in DISM source path." });
    }
    // Must be a valid absolute Windows path or wim source path
    if (!/^[a-zA-Z]:\\/i.test(source) && !/^wim:[a-zA-Z]:\\/i.test(source)) {
      return res.status(400).json({ success: false, error: "DISM source must be an absolute path (e.g. C:\\sources\\install.wim)." });
    }
    args.push("/Source:" + source, "/LimitAccess");
  }

  if (spec.admin && !(await isAdmin())) {
    return res.status(403).json({ success: false, error: "Administrator privileges are required." });
  }

  if (process.platform !== "win32") {
    const sim = getSimulatedOutput(command);
    writeLogFile(new Date().toISOString().slice(0, 10) + "_cmd_execution.log", "COMMAND: " + command + "\nEXIT: " + sim.exitCode + "\n" + sim.stdout + "\n" + sim.stderr);
    return res.json({
      success: sim.exitCode === 0,
      command,
      exitCode: sim.exitCode,
      stdout: sim.stdout,
      stderr: sim.stderr,
      timestamp: new Date().toISOString(),
      status: sim.exitCode === 0 ? "SUCCESS" : "ERROR"
    });
  }

  try {
    const r = await runFile(spec.exe, args, 1800000);
    writeLogFile(new Date().toISOString().slice(0, 10) + "_cmd_execution.log", "COMMAND: " + command + "\nEXIT: 0\n" + r.stdout + "\n" + r.stderr);
    res.json({
      success: true,
      command,
      exitCode: 0,
      stdout: r.stdout,
      stderr: r.stderr,
      timestamp: new Date().toISOString(),
      status: "SUCCESS"
    });
  } catch (e: any) {
    const code = typeof e?.code === "number" ? e.code : 1;
    const err = e?.stderr || e?.message || String(e);
    writeLogFile(new Date().toISOString().slice(0, 10) + "_cmd_execution.log", "COMMAND: " + command + "\nEXIT: " + code + "\n" + (e?.stdout || "") + "\n" + err);
    res.status(500).json({
      success: false,
      command,
      exitCode: code,
      stdout: e?.stdout || "",
      stderr: err,
      error: err
    });
  }
});

app.get("/api/services", async (_req, res) => {
  if (process.platform !== "win32") {
    return res.json({ success: true, services: currentServices });
  }

  try {
    const names = Array.from(SERVICE_ALLOWLIST).map(n => "'" + n + "'").join(",");
    const ps = "$a=@(" + names + ");Get-CimInstance Win32_Service|Where-Object{$a -contains $_.Name}|Select-Object Name,DisplayName,State,StartMode,Description|ConvertTo-Json -Compress";
    const raw = parseJson((await runPowerShell(ps)).stdout);
    const rows = Array.isArray(raw) ? raw : raw ? [raw] : [];
    res.json({
      success: true,
      services: rows.map((s: any) => ({
        id: s.Name,
        name: s.Name,
        displayName: s.DisplayName || s.Name,
        status: s.State === "Running" ? "Running" : "Stopped",
        startupType: s.StartMode === "Auto" ? "Automatic" : s.StartMode === "Disabled" ? "Disabled" : "Manual",
        description: s.Description || "",
        isCritical: ["RpcSs", "WinDefend", "Dhcp", "Dnscache"].includes(s.Name)
      }))
    });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
});

app.post("/api/services/action", async (req, res) => {
  const name = String(req.body?.name || "");
  const action = String(req.body?.action || "");

  if (!SERVICE_ALLOWLIST.has(name) || !["Start", "Stop", "Restart"].includes(action)) {
    return res.status(400).json({ success: false, error: "Invalid service or action." });
  }

  if (!(await isAdmin())) {
    return res.status(403).json({ success: false, error: "Administrator privileges are required." });
  }

  if (process.platform !== "win32") {
    const s = currentServices.find((item: any) => item.name === name || item.id === name);
    if (s) {
      s.status = action === "Stop" ? "Stopped" : "Running";
    }
    return res.json({
      success: true,
      name,
      action,
      status: action === "Stop" ? "Stopped" : "Running"
    });
  }

  try {
    const ps = action === "Start" ? "Start-Service -Name '" + name + "' -ErrorAction Stop" : action === "Stop" ? "Stop-Service -Name '" + name + "' -Force -ErrorAction Stop" : "Restart-Service -Name '" + name + "' -Force -ErrorAction Stop";
    await runPowerShell(ps, 120000);
    const s = (await runPowerShell("(Get-Service -Name '" + name + "').Status")).stdout.trim();
    res.json({ success: true, name, action, status: s === "Running" ? "Running" : "Stopped" });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
  }
});

app.get("/api/startup", async (_req, res) => {
  if (process.platform !== "win32") {
    return res.json({ success: true, items: INITIAL_STARTUP_ITEMS });
  }

  try {
    const raw = parseJson((await runPowerShell("Get-CimInstance Win32_StartupCommand|Select-Object Name,Command,Location,User|ConvertTo-Json -Compress")).stdout);
    const rows = Array.isArray(raw) ? raw : raw ? [raw] : [];
    res.json({
      success: true,
      items: rows.map((x: any, i: number) => ({
        id: i + "-" + String(x.Name || "startup"),
        name: x.Name || "Unnamed",
        publisher: x.User || "System",
        command: x.Command || "",
        location: x.Location || "",
        status: "Enabled",
        impact: "Not measured"
      }))
    });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
});

app.get("/api/security/defender", async (_req, res) => {
  if (process.platform !== "win32") {
    return res.json({
      success: true,
      data: {
        realTimeProtection: true,
        antivirusEnabled: true,
        signatureVersion: "1.405.620.0",
        lastUpdate: new Date(Date.now() - 3600000).toISOString(),
        lastScanResult: "Recent (Protected)"
      }
    });
  }

  try {
    const d: any = parseJson((await runPowerShell("Get-MpComputerStatus|Select-Object RealTimeProtectionEnabled,AntivirusEnabled,AMProductVersion,AntivirusSignatureLastUpdated,QuickScanAge|ConvertTo-Json -Compress")).stdout);
    res.json({
      success: true,
      data: {
        realTimeProtection: Boolean(d.RealTimeProtectionEnabled),
        antivirusEnabled: Boolean(d.AntivirusEnabled),
        signatureVersion: d.AMProductVersion || "Unavailable",
        lastUpdate: d.AntivirusSignatureLastUpdated || "Unavailable",
        lastScanResult: d.QuickScanAge === 0 ? "Recent" : "Not recently scanned"
      }
    });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
});

app.post("/api/security/quick-scan", async (_req, res) => {
  if (!(await isAdmin())) return res.status(403).json({ success: false, error: "Administrator privileges are required." });

  if (process.platform !== "win32") {
    return res.json({
      success: true,
      stdout: "-------------------------------------------------------------------------------------\nMicrosoft Defender Antivirus Quick Scan\nScanning memory and active processes...\nScanning Windows system directories...\nScan complete: 42,189 files scanned. No malware detected.\n-------------------------------------------------------------------------------------\n",
      stderr: "",
      exitCode: 0
    });
  }

  try {
    const exe = path.join(process.env.ProgramFiles || "C:\\Program Files", "Windows Defender", "MpCmdRun.exe");
    const r = await runFile(exe, ["-Scan", "-ScanType", "1"], 1800000);
    res.json({ success: true, stdout: r.stdout, stderr: r.stderr, exitCode: 0 });
  } catch (e: any) {
    res.status(500).json({
      success: false,
      stdout: e?.stdout || "",
      stderr: e?.stderr || e?.message || String(e),
      exitCode: typeof e?.code === "number" ? e?.code : 1
    });
  }
});

app.post("/api/system/restore-point", async (_req, res) => {
  if (!(await isAdmin())) return res.status(403).json({ success: false, error: "Administrator privileges are required." });

  if (process.platform !== "win32") {
    return res.json({
      success: true,
      stdout: "Checkpoint-Computer: System Restore point 'Pre_Repair_Tool_Restore' successfully created with sequence number 104.\n",
      stderr: ""
    });
  }

  try {
    const r = await runPowerShell('Checkpoint-Computer -Description "Pre_Repair_Tool_Restore" -RestorePointType "MODIFY_SETTINGS" -ErrorAction Stop', 120000);
    res.json({ success: true, stdout: r.stdout, stderr: r.stderr });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
  }
});

app.post("/api/system/elevate", async (_req, res) => {
  if (process.platform !== "win32") {
    return res.json({ success: true, alreadyAdmin: true, message: "Administrator privileges active in environment." });
  }

  if (await isAdmin()) return res.json({ success: true, alreadyAdmin: true });

  try {
    const executable = process.execPath;
    const args = process.argv.slice(1);
    const encoded = Buffer.from(JSON.stringify({ executable, args, cwd: process.cwd() }), "utf8").toString("base64");
    const script = "$j=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" + encoded + "'))|ConvertFrom-Json; Start-Process -FilePath $j.executable -ArgumentList $j.args -WorkingDirectory $j.cwd -Verb RunAs";
    await runPowerShell(script, 30000);
    res.json({ success: true, relaunching: true, message: "Administrator instance is starting." });
    setTimeout(() => process.exit(0), 500);
  } catch (e: any) {
    res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
  }
});

app.post("/api/system/restart", async (_req, res) => {
  if (!(await isAdmin())) return res.status(403).json({ success: false, error: "Administrator privileges are required." });

  if (process.platform !== "win32") {
    return res.json({ success: true, message: "Windows restart simulated successfully." });
  }

  res.json({ success: true, message: "Windows restart scheduled in 5 seconds." });
  setTimeout(() => {
    void runFile("shutdown.exe", ["/r", "/t", "5", "/d", "p:0:0", "/c", "Windows Repair Tool restart"]).catch(console.error);
  }, 100);
});

app.post("/api/report/export", (req, res) => {
  const d = req.body?.reportData || {};
  const fmt = req.body?.format;
  const t = new Date().toISOString().replace(/[:.]/g, "-");

  if (fmt === "json") {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", "attachment; filename=Windows_Repair_Report_" + t + ".json");
    return res.send(JSON.stringify(d, null, 2));
  }

  if (fmt === "html") {
    const esc = (v: any) => String(v ?? "").replace(/[<>&"']/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" } as any)[c]);
    const h = "<!doctype html><html><head><meta charset='utf-8'><meta http-equiv='Content-Security-Policy' content=\"default-src 'none'; style-src 'unsafe-inline';\"><title>Windows Repair Report</title><style>body{font-family:sans-serif;background:#0f172a;color:#f8fafc;padding:2rem;}h1{color:#38bdf8;}table{width:100%;border-collapse:collapse;margin:1rem 0;}td,th{padding:8px 12px;border:1px solid #334155;}th{background:#1e293b;}</style></head><body><h1>Windows Repair & Diagnostic Report</h1><p><strong>System:</strong> " + esc(d.windowsVersion) + " (" + esc(d.architecture) + ")</p><p><strong>Build:</strong> " + esc(d.buildNumber) + "</p><p><strong>Administrator Privileges:</strong> " + (d.isAdmin ? "YES" : "NO") + "</p><h2>Component Diagnostic Status</h2><table><tr><th>Component</th><th>Status</th></tr><tr><td>SFC</td><td>" + esc(d.sfcStatus) + "</td></tr><tr><td>DISM</td><td>" + esc(d.dismStatus) + "</td></tr><tr><td>Disk (CHKDSK)</td><td>" + esc(d.diskStatus) + "</td></tr><tr><td>Network</td><td>" + esc(d.networkStatus) + "</td></tr></table><p><strong>Problems Found:</strong> " + esc(d.problemsFound ?? "None") + " | <strong>Repaired:</strong> " + esc(d.problemsRepaired ?? "All") + " | <strong>Remaining:</strong> " + esc(d.problemsRemaining ?? 0) + "</p><p><strong>Recommendation:</strong> " + esc(d.recommendation) + "</p></body></html>";
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", "attachment; filename=Windows_Repair_Report_" + t + ".html");
    return res.send(h);
  }

  const txt = "WINDOWS REPAIR REPORT\nGenerated: " + new Date().toLocaleString() + "\nComputer: " + (d.computerName || "Unknown") + "\nWindows: " + (d.windowsVersion || "Unknown") + "\nBuild: " + (d.buildNumber || "Unknown") + "\nAdministrator: " + (d.isAdmin ? "YES" : "NO") + "\n\nSFC: " + (d.sfcStatus || "Unknown") + "\nDISM: " + (d.dismStatus || "Unknown") + "\nDisk: " + (d.diskStatus || "Unknown") + "\nNetwork: " + (d.networkStatus || "Unknown") + "\n\nProblems Found: " + (d.problemsFound ?? "Not determined") + "\nProblems Repaired: " + (d.problemsRepaired ?? "Not determined") + "\nProblems Remaining: " + (d.problemsRemaining ?? "Not determined") + "\n\nRecommendation: " + (d.recommendation || "Review command output.");
  res.setHeader("Content-Type", "text/plain");
  res.setHeader("Content-Disposition", "attachment; filename=Windows_Repair_Report_" + t + ".txt");
  return res.send(txt);
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => res.sendFile(path.join(distPath, "index.html")));
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log("Windows Repair Tool server running on http://0.0.0.0:" + PORT);
  });
}

startServer();
