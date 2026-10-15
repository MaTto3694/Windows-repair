import express, { Request, Response } from "express";
import path from "path";
import fs from "fs";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";
import { createServer as createViteServer } from "vite";

const execFileAsync = promisify(execFile);
const app = express();
const PORT = 3000;
app.use(express.json({ limit: "1mb" }));

// This repair API controls privileged local Windows operations. Restrict it to
// the local UI and reject unexpected Host/Origin values (including DNS rebinding).
const allowedLocalHosts = new Set(["localhost:3000", "127.0.0.1:3000"]);
const allowedLocalOrigins = new Set(["http://localhost:3000", "http://127.0.0.1:3000"]);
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

function writeLogFile(filename: string, content: string) {
  try { fs.appendFileSync(path.join(LOGS_DIR, filename), content + "\n", "utf8"); } catch (e) { console.error(e); }
}
async function runFile(exe: string, args: string[], timeout = 600000) {
  if (process.platform !== "win32") throw new Error("This operation requires a Windows server.");
  return execFileAsync(exe, args, { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 });
}
async function runPowerShell(script: string, timeout = 60000) {
  return runFile("powershell.exe", ["-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-Command",script], timeout);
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
  if (/activation will expire|will expire on|expires on/.test(text)) return "expiring";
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
    const ps = "$os=Get-WmiObject -Class Win32_OperatingSystem;$cpu=Get-WmiObject -Class Win32_Processor|Select-Object -First 1;$v=Get-WmiObject -Class Win32_LogicalDisk -Filter \\"DeviceID='C:'\\";$m=$null;if(Get-Command Get-MpComputerStatus -ErrorAction SilentlyContinue){$m=Get-MpComputerStatus -ErrorAction SilentlyContinue};$ram=[math]::Round($os.TotalVisibleMemorySize/1MB,1);$free=[math]::Round($os.FreePhysicalMemory/1MB,1);$disk=0;$dfree=0;if($v){$disk=[math]::Round($v.Size/1GB,1);$dfree=[math]::Round($v.FreeSpace/1GB,1)};$health='Unavailable';if($v -and $v.Status){$health=$v.Status};$rt=$false;$av=$false;$sig='Unavailable';$updated='Unavailable';if($m){$rt=$m.RealTimeProtectionEnabled;$av=$m.AntivirusEnabled;if($m.AMProductVersion){$sig=$m.AMProductVersion};if($m.AntivirusSignatureLastUpdated){$updated=$m.AntivirusSignatureLastUpdated.ToString('o')}};$values=@($os.Caption,$os.BuildNumber,$os.OSArchitecture,$cpu.Name,$ram,$free,$disk,$dfree,$health,$rt,$av,$sig,$updated);foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};[Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value)))}";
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

app.get("/api/logs", (_req,res) => {
  try { const logs=fs.readdirSync(LOGS_DIR).filter(f=>f.endsWith(".log")).map(filename=>{const p=path.join(LOGS_DIR,filename),s=fs.statSync(p);return {filename,size:s.size,modifiedAt:s.mtime.toISOString(),content:fs.readFileSync(p,"utf8")};}).sort((a,b)=>+new Date(b.modifiedAt)-+new Date(a.modifiedAt));res.json({success:true,logs}); } catch(e){res.status(500).json({success:false,error:String(e)});}
});
app.post("/api/logs",(req,res)=>{const b=req.body||{},op=String(b.operation||"unknown").replace(/[^a-zA-Z0-9_-]/g,"_").slice(0,80);writeLogFile(new Date().toISOString().slice(0,10)+"_"+op+".log","Timestamp: "+new Date().toISOString()+"\nOperation: "+b.operation+"\nCommand: "+b.command+"\nExit Code: "+b.exitCode+"\nResult: "+b.result+"\nSTDOUT:\n"+(b.output||"")+"\nSTDERR:\n"+(b.errorOutput||""));res.json({success:true});});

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
    args = [...spec.args, "/Source:" + source, "/LimitAccess"];
  }

  if (!spec) return res.status(403).json({ success: false, error: "Command is not in the strict whitelist." });
  if(spec.admin && !(await isAdmin()))return res.status(403).json({success:false,error:"Administrator privileges are required."});
  try{const r=await runFile(spec.exe,args,1800000);writeLogFile(new Date().toISOString().slice(0,10)+"_cmd_execution.log","COMMAND: "+command+"\nEXIT: 0\n"+r.stdout+"\n"+r.stderr);res.json({success:true,command,exitCode:0,stdout:r.stdout,stderr:r.stderr,timestamp:new Date().toISOString(),status:"SUCCESS"});}
  catch(e:any){const code=typeof e?.code==="number"?e.code:1,err=e?.stderr||e?.message||String(e);writeLogFile(new Date().toISOString().slice(0,10)+"_cmd_execution.log","COMMAND: "+command+"\nEXIT: "+code+"\n"+(e?.stdout||"")+"\n"+err);res.status(500).json({success:false,command,exitCode:code,stdout:e?.stdout||"",stderr:err,error:err});}
});

app.get("/api/services",async(_req,res)=>{
  if(process.platform!=="win32")return res.status(501).json({success:false,error:"Windows service information requires a Windows host."});
  try{const names=Array.from(SERVICE_ALLOWLIST).map(n=>"'"+n+"'").join(",");const ps="$a=@("+names+");Get-CimInstance Win32_Service|Where-Object{$a -contains $_.Name}|Select-Object Name,DisplayName,State,StartMode,Description|ConvertTo-Json -Compress";const raw=parseJson((await runPowerShell(ps)).stdout);const rows=Array.isArray(raw)?raw:raw?[raw]:[];res.json({success:true,services:rows.map((s:any)=>({id:s.Name,name:s.Name,displayName:s.DisplayName||s.Name,status:s.State==="Running"?"Running":"Stopped",startupType:s.StartMode==="Auto"?"Automatic":s.StartMode==="Disabled"?"Disabled":"Manual",description:s.Description||"",isCritical:["RpcSs","WinDefend","Dhcp","Dnscache"].includes(s.Name)}))});}catch(e){res.status(500).json({success:false,error:String(e)});}
});
app.post("/api/services/action",async(req,res)=>{
  const name=String(req.body?.name||""),action=String(req.body?.action||"");if(!SERVICE_ALLOWLIST.has(name)||!["Start","Stop","Restart"].includes(action))return res.status(400).json({success:false,error:"Invalid service or action."});if(!(await isAdmin()))return res.status(403).json({success:false,error:"Administrator privileges are required."});
  try{const ps=action==="Start"?"Start-Service -Name '"+name+"' -ErrorAction Stop":action==="Stop"?"Stop-Service -Name '"+name+"' -Force -ErrorAction Stop":"Restart-Service -Name '"+name+"' -Force -ErrorAction Stop";await runPowerShell(ps,120000);const s=(await runPowerShell("(Get-Service -Name '"+name+"').Status")).stdout.trim();res.json({success:true,name,action,status:s==="Running"?"Running":"Stopped"});}catch(e:any){res.status(500).json({success:false,error:e?.stderr||e?.message||String(e)});}
});

app.get("/api/startup",async(_req,res)=>{
  if(process.platform!=="win32")return res.status(501).json({success:false,error:"Windows startup information requires a Windows host."});
  try{const raw=parseJson((await runPowerShell("Get-CimInstance Win32_StartupCommand|Select-Object Name,Command,Location,User|ConvertTo-Json -Compress")).stdout);const rows=Array.isArray(raw)?raw:raw?[raw]:[];res.json({success:true,items:rows.map((x:any,i:number)=>({id:i+"-"+String(x.Name||"startup"),name:x.Name||"Unnamed",publisher:x.User||"System",command:x.Command||"",location:x.Location||"",status:"Enabled",impact:"Not measured"}))});}catch(e){res.status(500).json({success:false,error:String(e)});}
});
app.get("/api/security/defender",async(_req,res)=>{
  if(process.platform!=="win32")return res.status(400).json({success:false,error:"Windows only"});
  try{const d:any=parseJson((await runPowerShell("Get-MpComputerStatus|Select-Object RealTimeProtectionEnabled,AntivirusEnabled,AMProductVersion,AntivirusSignatureLastUpdated,QuickScanAge|ConvertTo-Json -Compress")).stdout);res.json({success:true,data:{realTimeProtection:Boolean(d.RealTimeProtectionEnabled),antivirusEnabled:Boolean(d.AntivirusEnabled),signatureVersion:d.AMProductVersion||"Unavailable",lastUpdate:d.AntivirusSignatureLastUpdated||"Unavailable",lastScanResult:d.QuickScanAge===0?"Recent":"Not recently scanned"}});}catch(e){res.status(500).json({success:false,error:String(e)});}
});
app.post("/api/security/quick-scan",async(_req,res)=>{if(!(await isAdmin()))return res.status(403).json({success:false,error:"Administrator privileges are required."});try{const exe=path.join(process.env.ProgramFiles||"C:\\Program Files","Windows Defender","MpCmdRun.exe");const r=await runFile(exe,["-Scan","-ScanType","1"],1800000);res.json({success:true,stdout:r.stdout,stderr:r.stderr,exitCode:0});}catch(e:any){res.status(500).json({success:false,stdout:e?.stdout||"",stderr:e?.stderr||e?.message||String(e),exitCode:typeof e?.code==="number"?e.code:1});}});
app.post("/api/system/restore-point",async(_req,res)=>{if(!(await isAdmin()))return res.status(403).json({success:false,error:"Administrator privileges are required."});try{const r=await runPowerShell('Checkpoint-Computer -Description "Pre_Repair_Tool_Restore" -RestorePointType "MODIFY_SETTINGS" -ErrorAction Stop',120000);res.json({success:true,stdout:r.stdout,stderr:r.stderr});}catch(e:any){res.status(500).json({success:false,error:e?.stderr||e?.message||String(e)});}});
app.post("/api/system/elevate",async(_req,res)=>{
  if(process.platform!=="win32") return res.status(400).json({success:false,error:"Windows only"});
  if(await isAdmin()) return res.json({success:true,alreadyAdmin:true});
  try {
    const executable = process.execPath;
    const args = process.argv.slice(1);
    const encoded = Buffer.from(JSON.stringify({executable,args,cwd:process.cwd()}),"utf8").toString("base64");
    const script = "$j=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" + encoded + "'))|ConvertFrom-Json; Start-Process -FilePath $j.executable -ArgumentList $j.args -WorkingDirectory $j.cwd -Verb RunAs";
    await runPowerShell(script,30000);
    res.json({success:true,relaunching:true,message:"Administrator instance is starting."});
    setTimeout(()=>process.exit(0),500);
  } catch(e:any) { res.status(500).json({success:false,error:e?.stderr||e?.message||String(e)}); }
});

app.post("/api/system/restart",async(_req,res)=>{if(!(await isAdmin()))return res.status(403).json({success:false,error:"Administrator privileges are required."});res.json({success:true,message:"Windows restart scheduled in 5 seconds."});setTimeout(()=>{void runFile("shutdown.exe",["/r","/t","5","/d","p:0:0","/c","Windows Repair Tool restart"]).catch(console.error);},100);});

app.post("/api/report/export",(req,res)=>{
  const d=req.body?.reportData||{},fmt=req.body?.format,t=new Date().toISOString().replace(/[:.]/g,"-");
  if(fmt==="json"){res.setHeader("Content-Type","application/json");res.setHeader("Content-Disposition","attachment; filename=Windows_Repair_Report_"+t+".json");return res.send(JSON.stringify(d,null,2));}
  if(fmt==="html"){const esc=(v:any)=>String(v??"").replace(/[<>&"']/g,c=>({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;","'":"&#39;"} as any)[c]);const h="<!doctype html><html><head><meta charset='utf-8'><title>Windows Repair Report</title></head><body><h1>Windows Repair Report</h1><p>System: "+esc(d.windowsVersion)+" ("+esc(d.architecture)+")</p><p>Build: "+esc(d.buildNumber)+"</p><p>Administrator: "+(d.isAdmin?"YES":"NO")+"</p><p>SFC: "+esc(d.sfcStatus)+"</p><p>DISM: "+esc(d.dismStatus)+"</p><p>Disk: "+esc(d.diskStatus)+"</p><p>Network: "+esc(d.networkStatus)+"</p><p>Found: "+esc(d.problemsFound ?? "Not determined")+" | Repaired: "+esc(d.problemsRepaired ?? "Not determined")+" | Remaining: "+esc(d.problemsRemaining ?? "Not determined")+"</p><p>"+esc(d.recommendation)+"</p></body></html>";res.setHeader("Content-Type","text/html");res.setHeader("Content-Disposition","attachment; filename=Windows_Repair_Report_"+t+".html");return res.send(h);}
  const txt="WINDOWS REPAIR REPORT\nGenerated: "+new Date().toLocaleString()+"\nComputer: "+(d.computerName||"Unknown")+"\nWindows: "+(d.windowsVersion||"Unknown")+"\nBuild: "+(d.buildNumber||"Unknown")+"\nAdministrator: "+(d.isAdmin?"YES":"NO")+"\n\nSFC: "+(d.sfcStatus||"Unknown")+"\nDISM: "+(d.dismStatus||"Unknown")+"\nDisk: "+(d.diskStatus||"Unknown")+"\nNetwork: "+(d.networkStatus||"Unknown")+"\n\nProblems Found: "+(d.problemsFound??"Not determined")+"\nProblems Repaired: "+(d.problemsRepaired??"Not determined")+"\nProblems Remaining: "+(d.problemsRemaining??"Not determined")+"\n\nRecommendation: "+(d.recommendation||"Review command output.");res.setHeader("Content-Type","text/plain");res.setHeader("Content-Disposition","attachment; filename=Windows_Repair_Report_"+t+".txt");return res.send(txt);
});
async function startServer(){if(process.env.NODE_ENV!=="production"){const vite=await createViteServer({server:{middlewareMode:true},appType:"spa"});app.use(vite.middlewares);}else{const distPath=path.join(process.cwd(),"dist");app.use(express.static(distPath));app.get("*",(_req,res)=>res.sendFile(path.join(distPath,"index.html")));}app.listen(PORT,"127.0.0.1",()=>console.log("Windows Repair Tool server running on http://localhost:"+PORT));}
startServer();
