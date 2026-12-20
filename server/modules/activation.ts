import fs from "fs";
import path from "path";
import type { Express } from "express";
import { decodePowerShellRows, decodePowerShellValues, runFile, runPowerShell } from "../core/exec";
import { updateDiagnosticReport, writeLogFile } from "../core/logs";
import { cscriptPath, isAdmin, windowsRoot } from "../core/os";

export type ActivationState = "activated" | "expiring" | "not_activated" | "mixed" | "unknown" | "unavailable";

export interface ActivationDetails {
  available: boolean;
  status: ActivationState;
  productName?: string;
  licenseChannel?: string;
  partialKey?: string;
  graceDaysRemaining?: number | null;
  message: string;
  output: string;
}

const PRODUCT_KEY_REGEX = /^[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}$/;

function findOfficeOsppPath(): string | null {
  const roots = [
    process.env.ProgramW6432,
    process.env.ProgramFiles,
    process.env["ProgramFiles(x86)"],
    "C:\\Program Files",
    "C:\\Program Files (x86)",
  ].filter((v): v is string => Boolean(v));

  const candidates: string[] = [];
  for (const root of Array.from(new Set(roots))) {
    for (const version of ["Office16", "Office15", "Office14", "Office12"]) {
      candidates.push(path.win32.join(root, "Microsoft Office", "root", version, "ospp.vbs"));
      candidates.push(path.win32.join(root, "Microsoft Office", version, "ospp.vbs"));
    }
  }
  return candidates.find((p) => fs.existsSync(p)) || null;
}

/**
 * Language-independent Windows activation status via WMI SoftwareLicensingProduct
 * (works identically on Arabic, English, French, or any localized Windows 7/8/10/11).
 */
async function readWindowsActivationStatus(): Promise<ActivationDetails> {
  const slmgrPath = path.win32.join(windowsRoot(), "System32", "slmgr.vbs");
  let slmgrOutput = "";
  if (fs.existsSync(cscriptPath()) && fs.existsSync(slmgrPath)) {
    try {
      const res = await runFile(cscriptPath(), ["//nologo", slmgrPath, "/xpr"], 30000);
      slmgrOutput = [res.stdout, res.stderr].filter(Boolean).join("\n").trim();
    } catch (e: any) {
      slmgrOutput = [e?.stdout, e?.stderr].filter(Boolean).join("\n").trim();
    }
  }

  try {
    const ps = [
      "$lic=Get-WmiObject -Class SoftwareLicensingProduct | Where-Object { $_.ApplicationID -eq '55c92734-d682-4d71-98e3-d6ec3f16059f' -and $_.PartialProductKey } | Select-Object -First 1;",
      "if(-not $lic){[Console]::Out.WriteLine('NONE');exit 0};",
      "$vals=@($lic.Name,$lic.Description,$lic.LicenseStatus,$lic.PartialProductKey,$lic.GracePeriodRemaining);",
      "foreach($v in $vals){if($null -eq $v -or [string]$v -eq ''){$v='__EMPTY__'};[Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$v)))}",
    ].join("");
    const raw = (await runPowerShell(ps, 25000)).stdout.trim();
    if (raw === "NONE") {
      return {
        available: true,
        status: "not_activated",
        message: "No Windows product key is installed.",
        output: slmgrOutput,
      };
    }

    const f = decodePowerShellValues(raw, 5);
    const productName = f[0] || "Windows";
    const licenseChannel = f[1] || "";
    const statusCode = Number(f[2]); // 0=Unlicensed, 1=Licensed, 2=OOBGrace, 3=OOTGrace, 4=NonGenuine, 5=Notification, 6=ExtendedGrace
    const partialKey = f[3] || "";
    const graceMinutes = Number(f[4]);
    const graceDays = Number.isFinite(graceMinutes) && graceMinutes > 0 ? Math.round(graceMinutes / 1440) : null;

    let status: ActivationState = "unknown";
    let message = "Windows license state returned diagnostic output.";
    if (statusCode === 1) {
      if (graceDays !== null && graceDays > 0 && /kms|volume/i.test(licenseChannel)) {
        status = "expiring";
        message = `Windows is activated (Volume/KMS, ~${graceDays} days remaining).`;
      } else {
        status = "activated";
        message = "Windows is permanently activated.";
      }
    } else if ([0, 2, 3, 4, 5, 6].includes(statusCode)) {
      status = "not_activated";
      message = "Windows is not activated. Activate using an existing valid license or enter a genuine product key.";
    }

    return {
      available: true,
      status,
      productName,
      licenseChannel,
      partialKey,
      graceDaysRemaining: graceDays,
      message,
      output: slmgrOutput || `LicenseStatus=${statusCode} | Key=***** -${partialKey} | ${licenseChannel}`,
    };
  } catch (e: any) {
    return {
      available: fs.existsSync(slmgrPath),
      status: "unknown",
      message: e?.stderr || e?.message || "Could not query Windows licensing WMI.",
      output: slmgrOutput,
    };
  }
}

/**
 * Language-independent Office activation status using WMI Office SoftwareLicensingProduct + Click-to-Run + ospp.vbs.
 */
async function readOfficeActivationStatus(): Promise<ActivationDetails> {
  const osppPath = findOfficeOsppPath();
  let osppOutput = "";
  if (osppPath && fs.existsSync(cscriptPath())) {
    try {
      const r = await runFile(cscriptPath(), ["//nologo", osppPath, "/dstatusall"], 45000);
      osppOutput = [r.stdout, r.stderr].filter(Boolean).join("\n").trim();
    } catch (e: any) {
      osppOutput = [e?.stdout, e?.stderr].filter(Boolean).join("\n").trim();
    }
  }

  try {
    const ps = [
      "function Emit([string]$tag,[object[]]$vals){$p=@($tag);foreach($v in $vals){if($null -eq $v -or [string]$v -eq ''){$v='__EMPTY__'};$p+=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$v))};[Console]::Out.WriteLine(($p -join '|'))};",
      "$prods=@(Get-WmiObject -Class SoftwareLicensingProduct -ErrorAction SilentlyContinue|Where-Object{$_.ApplicationID -eq '0ff1ce15-a989-479d-af46-f275c6370663' -and $_.PartialProductKey});",
      "foreach($p in $prods){Emit 'LIC' @($p.Name,$p.Description,$p.LicenseStatus,$p.PartialProductKey,$p.GracePeriodRemaining)};",
      "try{$c2r=Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Office\\ClickToRun\\Configuration' -ErrorAction SilentlyContinue;if($c2r){Emit 'C2R' @($c2r.ProductReleaseIds,$c2r.VersionToReport,'','','')}}catch{};",
    ].join("");
    const rows = decodePowerShellRows((await runPowerShell(ps, 25000)).stdout, 6);
    const licRows = rows.filter((r) => r[0] === "LIC");
    const c2rRow = rows.find((r) => r[0] === "C2R");

    if (licRows.length > 0) {
      const codes = licRows.map((r) => Number(r[3]));
      const licensedCount = codes.filter((c) => c === 1).length;
      const status: ActivationState =
        licensedCount === codes.length ? "activated" : licensedCount > 0 ? "mixed" : "not_activated";
      const first = licRows[0];
      const graceMin = Number(first[5]);
      return {
        available: Boolean(osppPath),
        status,
        productName: first[1] || (c2rRow && c2rRow[1]) || "Microsoft Office",
        licenseChannel: first[2] || "",
        partialKey: first[4] || "",
        graceDaysRemaining: Number.isFinite(graceMin) && graceMin > 0 ? Math.round(graceMin / 1440) : null,
        message:
          status === "activated"
            ? "Microsoft Office reports an active license."
            : status === "mixed"
              ? "Multiple Office licenses found with mixed states."
              : "Microsoft Office is not activated.",
        output: osppOutput || licRows.map((r) => `${r[1]} | Status=${r[3]} | Key=${r[4]}`).join("\n"),
      };
    }

    if (c2rRow) {
      return {
        available: Boolean(osppPath),
        status: "unknown",
        productName: c2rRow[1] || "Microsoft 365 / Office",
        message: "Microsoft 365 / Click-to-Run Office detected. Subscription activation is managed via your Microsoft account inside Office.",
        output: osppOutput || `ClickToRun Products: ${c2rRow[1]} (v${c2rRow[2]})`,
      };
    }
  } catch {
    // Fall through to ospp check
  }

  if (!osppPath) {
    return {
      available: false,
      status: "unavailable",
      message: "No supported Microsoft Office installation (OSPP / SoftwareLicensingProduct) was detected on this PC.",
      output: "",
    };
  }

  return {
    available: true,
    status: "unknown",
    message: "Office ospp.vbs was found. Review the output below.",
    output: osppOutput,
  };
}

export function registerActivationRoutes(app: Express): void {
  app.get("/api/activation/status", async (_req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "License activation checks require a Windows host." });
    }
    const [windows, office] = await Promise.all([readWindowsActivationStatus(), readOfficeActivationStatus()]);
    updateDiagnosticReport({
      activation: {
        timestamp: new Date().toISOString(),
        windowsStatus: windows.status,
        officeStatus: office.status,
      },
    });
    res.json({ success: true, data: { windows, office } });
  });

  app.post("/api/activation/windows/activate", async (_req, res) => {
    if (process.platform !== "win32") return res.status(501).json({ success: false, message: "Windows only.", output: "" });
    if (!(await isAdmin())) return res.status(403).json({ success: false, message: "Administrator privileges are required.", output: "" });
    const slmgrPath = path.win32.join(windowsRoot(), "System32", "slmgr.vbs");
    if (!fs.existsSync(slmgrPath)) return res.status(404).json({ success: false, message: "slmgr.vbs was not found.", output: "" });
    try {
      const result = await runFile(cscriptPath(), ["//nologo", slmgrPath, "/ato"], 180000);
      const verify = await readWindowsActivationStatus();
      const output = ["Windows activation request:", result.stdout, result.stderr, "Current status:", verify.output]
        .filter(Boolean)
        .join("\n")
        .trim();
      writeLogFile(new Date().toISOString().slice(0, 10) + "_activation.log", "Windows /ato\n" + output);
      res.json({ success: true, message: verify.message, output, status: verify });
    } catch (e: any) {
      const output = [e?.stdout, e?.stderr, e?.message].filter(Boolean).join("\n").trim();
      res.status(500).json({ success: false, message: "Windows activation could not be completed.", output });
    }
  });

  app.post("/api/activation/windows/key", async (req, res) => {
    if (process.platform !== "win32") return res.status(501).json({ success: false, message: "Windows only.", output: "" });
    if (!(await isAdmin())) return res.status(403).json({ success: false, message: "Administrator privileges are required.", output: "" });
    const key = String(req.body?.productKey || "").trim().toUpperCase();
    if (!PRODUCT_KEY_REGEX.test(key)) {
      return res.status(400).json({ success: false, message: "Enter a valid 25-character product key (XXXXX-XXXXX-XXXXX-XXXXX-XXXXX).", output: "" });
    }
    const slmgrPath = path.win32.join(windowsRoot(), "System32", "slmgr.vbs");
    try {
      const r1 = await runFile(cscriptPath(), ["//nologo", slmgrPath, "/ipk", key], 60000);
      const r2 = await runFile(cscriptPath(), ["//nologo", slmgrPath, "/ato"], 180000).catch((e: any) => ({
        stdout: e?.stdout || "",
        stderr: e?.stderr || e?.message || "",
      }));
      const verify = await readWindowsActivationStatus();
      const output = [r1.stdout, r1.stderr, r2.stdout, r2.stderr].filter(Boolean).join("\n").trim();
      // Never write the full product key to log files
      writeLogFile(new Date().toISOString().slice(0, 10) + "_activation.log", `Windows /ipk ***** -${key.slice(-5)}\n${verify.status}`);
      res.json({ success: true, message: verify.message, output, status: verify });
    } catch (e: any) {
      const output = [e?.stdout, e?.stderr, e?.message].filter(Boolean).join("\n").trim();
      res.status(500).json({ success: false, message: "Could not install the product key.", output });
    }
  });

  app.post("/api/activation/office/activate", async (_req, res) => {
    if (process.platform !== "win32") return res.status(501).json({ success: false, message: "Windows only.", output: "" });
    if (!(await isAdmin())) return res.status(403).json({ success: false, message: "Administrator privileges are required.", output: "" });
    const officeScript = findOfficeOsppPath();
    if (!officeScript) return res.status(404).json({ success: false, message: "ospp.vbs was not found.", output: "" });
    try {
      const result = await runFile(cscriptPath(), ["//nologo", officeScript, "/act"], 180000);
      const verify = await readOfficeActivationStatus();
      const output = ["Office activation request:", result.stdout, result.stderr, "Current status:", verify.output]
        .filter(Boolean)
        .join("\n")
        .trim();
      writeLogFile(new Date().toISOString().slice(0, 10) + "_activation.log", "Office /act\n" + output);
      res.json({ success: true, message: verify.message, output, status: verify });
    } catch (e: any) {
      const output = [e?.stdout, e?.stderr, e?.message].filter(Boolean).join("\n").trim();
      res.status(500).json({ success: false, message: "Office activation could not be completed.", output });
    }
  });

  app.post("/api/activation/office/key", async (req, res) => {
    if (process.platform !== "win32") return res.status(501).json({ success: false, message: "Windows only.", output: "" });
    if (!(await isAdmin())) return res.status(403).json({ success: false, message: "Administrator privileges are required.", output: "" });
    const key = String(req.body?.productKey || "").trim().toUpperCase();
    if (!PRODUCT_KEY_REGEX.test(key)) {
      return res.status(400).json({ success: false, message: "Enter a valid 25-character Office product key.", output: "" });
    }
    const officeScript = findOfficeOsppPath();
    if (!officeScript) return res.status(404).json({ success: false, message: "ospp.vbs was not found.", output: "" });
    try {
      const r1 = await runFile(cscriptPath(), ["//nologo", officeScript, `/inpkey:${key}`], 60000);
      const r2 = await runFile(cscriptPath(), ["//nologo", officeScript, "/act"], 180000).catch((e: any) => ({
        stdout: e?.stdout || "",
        stderr: e?.stderr || e?.message || "",
      }));
      const verify = await readOfficeActivationStatus();
      const output = [r1.stdout, r1.stderr, r2.stdout, r2.stderr].filter(Boolean).join("\n").trim();
      writeLogFile(new Date().toISOString().slice(0, 10) + "_activation.log", `Office /inpkey ***** -${key.slice(-5)}\n${verify.status}`);
      res.json({ success: true, message: verify.message, output, status: verify });
    } catch (e: any) {
      const output = [e?.stdout, e?.stderr, e?.message].filter(Boolean).join("\n").trim();
      res.status(500).json({ success: false, message: "Could not install the Office product key.", output });
    }
  });
}
