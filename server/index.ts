import express from "express";
import fs from "fs";
import path from "path";
import {
  getDiagnosticReport,
  listLogFiles,
  pruneOldLogs,
  writeLogFile,
} from "./core/logs";
import {
  collectSystemInfo,
  elevateCurrentProcess,
  isAdmin,
  scheduleWindowsRestart,
} from "./core/os";
import { loadSettings, saveSettings } from "./core/settings";
import { registerActivationRoutes } from "./modules/activation";
import { registerBackupRoutes } from "./modules/backup";
import { registerDriverRoutes } from "./modules/drivers";
import { registerHardwareRoutes } from "./modules/hardware";
import { registerLaptopRoutes } from "./modules/laptop";
import { registerNetworkRoutes } from "./modules/network";
import { registerOsRepairRoutes } from "./modules/osRepair";
import { registerStorageRoutes } from "./modules/storage";

const app = express();
const PORT = Number(process.env.TRUSTKEY_PORT || 3000);
app.use(express.json({ limit: "2mb" }));

// Restrict privileged local API to local UI origins (prevents DNS rebinding & CSRF)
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

// Prune expired logs once on startup
pruneOldLogs();

// System core routes
app.get("/api/system/info", async (_req, res) => {
  try {
    const data = await collectSystemInfo();
    res.json({ success: true, data });
  } catch (e: any) {
    res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
  }
});

app.post("/api/system/elevate", async (_req, res) => {
  try {
    const result = await elevateCurrentProcess();
    res.json({ success: true, ...result, message: result.alreadyAdmin ? "Already running as Administrator." : "Administrator instance is starting." });
    if (result.relaunching) {
      setTimeout(() => process.exit(0), 600);
    }
  } catch (e: any) {
    res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
  }
});

app.post("/api/system/restart", async (_req, res) => {
  if (!(await isAdmin())) {
    return res.status(403).json({ success: false, error: "Administrator privileges are required." });
  }
  res.json({ success: true, message: "Windows restart scheduled in 5 seconds." });
  setTimeout(() => {
    void scheduleWindowsRestart().catch(console.error);
  }, 100);
});

// Persisted Settings routes
app.get("/api/settings", (_req, res) => {
  res.json({ success: true, data: loadSettings() });
});

app.put("/api/settings", (req, res) => {
  const updated = saveSettings(req.body || {});
  const pruned = pruneOldLogs();
  res.json({ success: true, data: updated, prunedLogs: pruned });
});

// Logs routes
app.get("/api/logs", (_req, res) => {
  try {
    res.json({ success: true, logs: listLogFiles() });
  } catch (e: any) {
    res.status(500).json({ success: false, error: String(e) });
  }
});

app.post("/api/logs", (req, res) => {
  const b = req.body || {};
  const op = String(b.operation || "unknown")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 80);
  writeLogFile(
    new Date().toISOString().slice(0, 10) + "_" + op + ".log",
    `Timestamp: ${new Date().toISOString()}\nOperation: ${b.operation}\nCommand: ${b.command}\nExit Code: ${b.exitCode}\nResult: ${b.result}\nSTDOUT:\n${b.output || ""}\nSTDERR:\n${b.errorOutput || ""}`
  );
  res.json({ success: true });
});

app.post("/api/logs/prune", (_req, res) => {
  const removed = pruneOldLogs();
  res.json({ success: true, removed });
});

// Real aggregated Diagnostic Report state & bilingual export (HTML / TXT / JSON)
app.get("/api/report/state", (_req, res) => {
  res.json({ success: true, data: getDiagnosticReport() });
});

function escHtml(v: unknown): string {
  return String(v ?? "").replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

function fmtBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "—";
  if (n < 1024) return n + " B";
  const units = ["KB", "MB", "GB", "TB"];
  let v = n;
  let u = -1;
  do {
    v /= 1024;
    u++;
  } while (v >= 1024 && u < units.length - 1);
  return v.toFixed(v >= 10 ? 1 : 2) + " " + units[u];
}

app.post("/api/report/export", (req, res) => {
  const realState = getDiagnosticReport();
  const d = req.body?.reportData && typeof req.body.reportData === "object" ? { ...realState, ...req.body.reportData } : realState;
  const fmt = req.body?.format === "json" || req.body?.format === "html" ? req.body.format : "txt";
  const lang: "ar" | "en" = req.body?.language === "ar" || req.body?.language === "en" ? req.body.language : loadSettings().language;
  const isAr = lang === "ar";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");

  if (fmt === "json") {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename=TrustKey_Repair_Report_${stamp}.json`);
    return res.send(JSON.stringify(d, null, 2));
  }

  const repairedList = (d.osRepair && d.osRepair.repairedFiles) || [];
  const unrepairedList = (d.osRepair && d.osRepair.unrepairedFiles) || [];

  if (fmt === "html") {
    const title = isAr ? "تقرير فحص وإصلاح نظام التشغيل — Trust Key" : "Windows Diagnostic & Repair Report — Trust Key";
    const html = `<!doctype html>
<html lang="${lang}" dir="${isAr ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8" />
<title>${escHtml(title)}</title>
<style>
  body { font-family: 'Segoe UI', Tahoma, sans-serif; background: #0f172a; color: #e2e8f0; padding: 28px; line-height: 1.6; }
  .card { background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 18px; margin-bottom: 16px; }
  h1 { color: #38bdf8; margin: 0 0 6px; font-size: 22px; }
  h2 { color: #7dd3fc; margin: 0 0 10px; font-size: 16px; border-bottom: 1px solid #334155; padding-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: start; padding: 8px; border-bottom: 1px solid #334155; }
  .ok { color: #34d399; font-weight: bold; }
  .warn { color: #fbbf24; font-weight: bold; }
  .err { color: #f87171; font-weight: bold; }
  code { background: #0f172a; padding: 2px 6px; border-radius: 4px; font-family: Consolas, monospace; font-size: 12px; }
</style>
</head>
<body>
  <div class="card">
    <h1>${escHtml(title)}</h1>
    <p>${isAr ? "تاريخ التقرير:" : "Generated:"} <strong>${escHtml(new Date().toLocaleString())}</strong></p>
    <p>${isAr ? "اسم الجهاز:" : "Computer:"} <strong>${escHtml(d.computerName)}</strong> | ${isAr ? "النظام:" : "OS:"} <strong>${escHtml(d.windowsVersion)}</strong> (${escHtml(d.buildNumber)} / ${escHtml(d.architecture)}) | ${isAr ? "صلاحيات مسؤول:" : "Admin:"} <strong>${d.isAdmin ? (isAr ? "نعم" : "Yes") : (isAr ? "لا" : "No")}</strong></p>
  </div>

  <div class="card">
    <h2>${isAr ? "1. فحص وإصلاح ملفات النظام (OS Integrity)" : "1. OS Integrity & File Repair"}</h2>
    ${
      d.osRepair
        ? `<p><strong>${isAr ? "النتيجة:" : "Outcome:"}</strong> ${escHtml(d.osRepair.outcome)} | SFC: ${escHtml(d.osRepair.sfcStatus)} | DISM: ${escHtml(d.osRepair.dismStatus)}</p>
           <p>${escHtml(d.osRepair.summary)}</p>
           <p class="ok">${isAr ? "ملفات تم إصلاحها:" : "Repaired files:"} ${repairedList.length}</p>
           ${repairedList.length ? `<ul>${repairedList.map((f: any) => `<li><code>${escHtml(f.file)}</code></li>`).join("")}</ul>` : ""}
           <p class="${unrepairedList.length ? "err" : "ok"}">${isAr ? "ملفات لم يتم إصلاحها:" : "Unrepaired files:"} ${unrepairedList.length}</p>
           ${unrepairedList.length ? `<ul>${unrepairedList.map((f: any) => `<li><code>${escHtml(f.file)}</code></li>`).join("")}</ul>` : ""}`
        : `<p>${isAr ? "لم يتم تشغيل فحص النظام بعد في هذه الجلسة." : "No OS integrity scan has been run yet."}</p>`
    }
  </div>

  <div class="card">
    <h2>${isAr ? "2. المكونات والحرارة واختبار الضغط" : "2. Hardware Health & Stress Test"}</h2>
    ${
      d.hardware
        ? `<p>CPU: <strong>${escHtml(d.hardware.cpuName)}</strong> | RAM: <strong>${escHtml(d.hardware.ramSummary)}</strong> | ${isAr ? "أقصى حرارة:" : "Max CPU Temp:"} <strong>${d.hardware.maxCpuTempC != null ? escHtml(d.hardware.maxCpuTempC) + " °C" : "N/A"}</strong></p>
           <p>${isAr ? "حالة الأقراص:" : "Disks:"} <strong>${escHtml(d.hardware.diskHealthSummary)}</strong> | ${isAr ? "اختبار الضغط:" : "Stress Verdict:"} <strong>${escHtml(d.hardware.stressTestVerdict || "Not run")}</strong></p>`
        : `<p>${isAr ? "لم يتم تشغيل فحص المكونات بعد." : "Hardware check not run yet."}</p>`
    }
  </div>

  <div class="card">
    <h2>${isAr ? "3. تحليل المساحة والتخزين" : "3. Storage & Space Usage"}</h2>
    ${
      d.storage
        ? `<p>${isAr ? "القرص:" : "Drive:"} <strong>${escHtml(d.storage.driveLetter)}</strong> | ${isAr ? "متاح:" : "Free:"} <strong>${fmtBytes(d.storage.freeBytes)}</strong> / ${fmtBytes(d.storage.totalBytes)}</p>
           ${
             d.storage.topSpaceHogs && d.storage.topSpaceHogs.length
               ? `<table><thead><tr><th>${isAr ? "الفئة" : "Category"}</th><th>${isAr ? "المسار" : "Path"}</th><th>${isAr ? "الحجم" : "Size"}</th></tr></thead><tbody>${d.storage.topSpaceHogs
                   .map((h: any) => `<tr><td>${escHtml(h.label)}</td><td><code>${escHtml(h.path)}</code></td><td>${fmtBytes(h.sizeBytes)}</td></tr>`)
                   .join("")}</tbody></table>`
               : ""
           }`
        : `<p>${isAr ? "لم يتم تشغيل تحليل التخزين بعد." : "Storage analysis not run yet."}</p>`
    }
  </div>

  <div class="card">
    <h2>${isAr ? "4. الشبكة والشير والتعريفات والتفعيل والنسخ الاحتياطي" : "4. Network, Sharing, Drivers, Activation & Backup"}</h2>
    <table>
      <tbody>
        <tr><th>${isAr ? "الشبكة والإنترنت" : "Network"}</th><td>${d.network ? `${escHtml(d.network.internetStatus)} | IP: ${escHtml(d.network.ipv4)} | ${escHtml(d.network.diagnosis)}` : "—"}</td></tr>
        <tr><th>${isAr ? "الشير المحلي" : "File Sharing"}</th><td>${d.sharing ? `${escHtml(d.sharing.status)} (${escHtml(d.sharing.networkCategory)})` : "—"}</td></tr>
        <tr><th>${isAr ? "التعريفات" : "Drivers"}</th><td>${d.drivers ? `${d.drivers.totalDrivers} drivers | ${d.drivers.problemDevices} error(s)` : "—"}</td></tr>
        <tr><th>${isAr ? "التفعيل" : "Activation"}</th><td>${d.activation ? `Windows: ${escHtml(d.activation.windowsStatus)} | Office: ${escHtml(d.activation.officeStatus)}` : "—"}</td></tr>
        <tr><th>${isAr ? "آخر نسخة احتياطية" : "Last Backup"}</th><td>${d.backup ? `${escHtml(d.backup.lastAction)} (${escHtml(d.backup.destination || "")})` : "—"}</td></tr>
        ${
          d.laptopInspection
            ? `<tr><th>${isAr ? "فحص اللاب المستعمل" : "Used Laptop Check"}</th><td>${isAr ? "البطارية:" : "Battery:"} ${d.laptopInspection.batteryHealthPercent != null ? escHtml(d.laptopInspection.batteryHealthPercent) + "%" : "N/A"} | ${isAr ? "الشاشة:" : "Screen:"} ${escHtml(d.laptopInspection.screenStatus)} | ${isAr ? "الكيبورد:" : "Keyboard:"} ${escHtml(d.laptopInspection.keyboardStatus)} (${d.laptopInspection.keyboardTestedCount}) | ${isAr ? "الصوت:" : "Audio:"} ${escHtml(d.laptopInspection.audioStatus)} | ${isAr ? "الكاميرا:" : "Camera:"} ${escHtml(d.laptopInspection.cameraStatus)}</td></tr>`
            : ""
        }
      </tbody>
    </table>
  </div>
</body>
</html>`;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename=TrustKey_Repair_Report_${stamp}.html`);
    return res.send(html);
  }

  const lines = [
    isAr ? "=== تقرير فحص وإصلاح نظام التشغيل — Trust Key ===" : "=== TRUST KEY WINDOWS DIAGNOSTIC & REPAIR REPORT ===",
    `${isAr ? "التاريخ" : "Generated"}: ${new Date().toLocaleString()}`,
    `${isAr ? "الجهاز" : "Computer"}: ${d.computerName}`,
    `${isAr ? "النظام" : "Windows"}: ${d.windowsVersion} (${d.buildNumber} / ${d.architecture})`,
    `${isAr ? "مسؤول" : "Administrator"}: ${d.isAdmin ? "YES" : "NO"}`,
    "",
    isAr ? "[1] فحص وإصلاح النظام:" : "[1] OS INTEGRITY & REPAIR:",
    d.osRepair
      ? `  Outcome: ${d.osRepair.outcome} | SFC: ${d.osRepair.sfcStatus} | DISM: ${d.osRepair.dismStatus}\n  Summary: ${d.osRepair.summary}\n  Repaired Files (${repairedList.length}): ${repairedList.map((f: any) => f.file).join(", ") || "None"}\n  Unrepaired Files (${unrepairedList.length}): ${unrepairedList.map((f: any) => f.file).join(", ") || "None"}`
      : "  Not run yet.",
    "",
    isAr ? "[2] المكونات والحرارة:" : "[2] HARDWARE & STRESS:",
    d.hardware
      ? `  CPU: ${d.hardware.cpuName} | RAM: ${d.hardware.ramSummary} | Max Temp: ${d.hardware.maxCpuTempC ?? "N/A"}C\n  Disks: ${d.hardware.diskHealthSummary} | Stress: ${d.hardware.stressTestVerdict || "Not run"}`
      : "  Not run yet.",
    "",
    isAr ? "[3] الشبكة / الشير / التعريفات / التفعيل:" : "[3] NETWORK / SHARING / DRIVERS / ACTIVATION:",
    `  Network: ${d.network ? `${d.network.internetStatus} (${d.network.ipv4}) - ${d.network.diagnosis}` : "Not checked"}`,
    `  Sharing: ${d.sharing ? `${d.sharing.status} (${d.sharing.networkCategory})` : "Not checked"}`,
    `  Drivers: ${d.drivers ? `${d.drivers.totalDrivers} drivers, ${d.drivers.problemDevices} problem device(s)` : "Not checked"}`,
    `  Activation: ${d.activation ? `Windows=${d.activation.windowsStatus}, Office=${d.activation.officeStatus}` : "Not checked"}`,
    `  Backup: ${d.backup ? `${d.backup.lastAction} (${d.backup.destination || ""})` : "Not run"}`,
    ...(d.laptopInspection
      ? [
          "",
          isAr ? "[4] فحص اللاب المستعمل:" : "[4] USED LAPTOP INSPECTION:",
          `  Battery: ${d.laptopInspection.batteryHealthPercent != null ? d.laptopInspection.batteryHealthPercent + "%" : "N/A"} (Cycles: ${d.laptopInspection.batteryCycles ?? "N/A"})`,
          `  Screen: ${d.laptopInspection.screenStatus} | Keyboard: ${d.laptopInspection.keyboardStatus} (${d.laptopInspection.keyboardTestedCount} keys) | Audio: ${d.laptopInspection.audioStatus}`,
          `  Camera: ${d.laptopInspection.cameraStatus} | Touchpad: ${d.laptopInspection.touchpadStatus} | Disk: ${d.laptopInspection.diskSummary}`,
          ...(d.laptopInspection.notes ? [`  Notes: ${d.laptopInspection.notes}`] : []),
        ]
      : []),
  ];
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename=TrustKey_Repair_Report_${stamp}.txt`);
  return res.send(lines.join("\n"));
});

// Register all feature modules
registerOsRepairRoutes(app);
registerHardwareRoutes(app);
registerLaptopRoutes(app);
registerStorageRoutes(app);
registerNetworkRoutes(app);
registerDriverRoutes(app);
registerActivationRoutes(app);
registerBackupRoutes(app);

async function startServer() {
  const isDevelopment = process.env.npm_lifecycle_event === "dev" || process.env.NODE_ENV === "development";
  if (isDevelopment) {
    const { createServer } = await import("vite");
    const vite = await createServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    const distPath = process.env.TRUSTKEY_APP_DIST || path.join(process.cwd(), "dist");
    if (!fs.existsSync(path.join(distPath, "index.html"))) {
      throw new Error("Production assets were not found. Run npm run build before starting the production server.");
    }
    app.use(express.static(distPath));
    app.get("*", (_req, res) => res.sendFile(path.join(distPath, "index.html")));
  }
  app.listen(PORT, "127.0.0.1", () => {
    console.log("Trust Key Windows Repair server running on http://127.0.0.1:" + PORT);
  });
}

void startServer();
