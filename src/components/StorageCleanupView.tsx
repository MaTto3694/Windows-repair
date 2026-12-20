import React, { useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Download,
  HardDrive,
  Info,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { SPACE_EXPLANATIONS, useI18n } from "../i18n";
import {
  fetchCleanupPreview,
  fetchStorageActivity,
  fetchStorageDrives,
  fetchStorageMonitorStatus,
  runSafeCleanup,
  scanLargestFiles,
  startStorageMonitor,
  stopStorageMonitor,
  toggleHibernation,
} from "../services/api";
import {
  CleanupPreviewData,
  CleanupRunResult,
  StorageActivityEntry,
  StorageDrive,
  StorageMonitorStatus,
  StorageScanResult,
} from "../types";

type SubTab = "analyze" | "cleanup" | "monitor";

const CLEANUP_LABELS: Record<string, { ar: string; en: string; descAr: string; descEn: string }> = {
  user_temp: {
    ar: "ملفات المستخدم المؤقتة (%TEMP%)",
    en: "User Temp Files (%TEMP%)",
    descAr: "ملفات مؤقتة آمنة تمامًا تتركها البرامج.",
    descEn: "Completely safe temporary files left by applications.",
  },
  windows_temp: {
    ar: "ملفات ويندوز المؤقتة (Windows\\Temp)",
    en: "Windows Temp Folder",
    descAr: "ملفات مؤقتة للنظام والمثبتات.",
    descEn: "Temporary OS and installer files.",
  },
  windows_update_cache: {
    ar: "كاش تحديثات ويندوز (SoftwareDistribution)",
    en: "Windows Update Download Cache",
    descAr: "يوقف خدمة التحديث لحظيًا، يمسح ملفات التنزيل القديمة، ويعيد تشغيلها.",
    descEn: "Temporarily stops Windows Update, clears old downloads, and restarts services.",
  },
  crash_dumps: {
    ar: "ملفات الأعطال (Minidump & MEMORY.DMP)",
    en: "Crash Dumps (Minidump / MEMORY.DMP)",
    descAr: "ملفات كبيرة يحفظها النظام عند الشاشة الزرقاء.",
    descEn: "Large memory dumps saved after system crashes.",
  },
  wer_reports: {
    ar: "تقارير أخطاء ويندوز (WER)",
    en: "Windows Error Reporting Archive",
    descAr: "سجلات أخطاء قديمة للتطبيقات.",
    descEn: "Old archived error reports.",
  },
  prefetch: {
    ar: "ملفات Prefetch القديمة",
    en: "Prefetch Cache",
    descAr: "ملفات تسريع مؤقتة يعيد ويندوز إنشاءها تلقائيًا.",
    descEn: "Cache automatically rebuilt by Windows.",
  },
  recycle_bin: {
    ar: "إفراغ سلة المحذوفات",
    en: "Empty Recycle Bin",
    descAr: "حذف نهائي للملفات الموجودة داخل سلة المحذوفات.",
    descEn: "Permanently deletes items currently in the Recycle Bin.",
  },
  winsxs_cleanup: {
    ar: "تنظيف مخزن التحديثات (DISM StartComponentCleanup)",
    en: "WinSxS Component Cleanup (DISM)",
    descAr: "إزالة التحديثات القديمة المستبدلة رسميًا (Win 8/10/11).",
    descEn: "Officially removes superseded updates from WinSxS (Win 8/10/11).",
  },
};

function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return bytes + " B";
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes;
  let u = -1;
  do {
    v /= 1024;
    u++;
  } while (v >= 1024 && u < units.length - 1);
  return v.toFixed(v >= 10 ? 1 : 2) + " " + units[u];
}

export const StorageCleanupView: React.FC = () => {
  const { lang, t } = useI18n();
  const [subTab, setSubTab] = useState<SubTab>("analyze");
  const [drives, setDrives] = useState<StorageDrive[]>([]);
  const [selectedDrive, setSelectedDrive] = useState("");
  const [loadingDrives, setLoadingDrives] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scan, setScan] = useState<StorageScanResult | null>(null);
  const [error, setError] = useState("");

  // Cleanup state
  const [cleanupPreview, setCleanupPreview] = useState<CleanupPreviewData | null>(null);
  const [cleanupLoading, setCleanupLoading] = useState(false);
  const [selectedTargets, setSelectedTargets] = useState<string[]>([
    "user_temp",
    "windows_temp",
    "windows_update_cache",
    "crash_dumps",
    "wer_reports",
  ]);
  const [cleaning, setCleaning] = useState(false);
  const [cleanupResult, setCleanupResult] = useState<CleanupRunResult | null>(null);
  const [hiberBusy, setHiberBusy] = useState(false);

  // Monitor state
  const [monitors, setMonitors] = useState<StorageMonitorStatus[]>([]);
  const [activity, setActivity] = useState<StorageActivityEntry[]>([]);
  const [monitorBusy, setMonitorBusy] = useState(false);

  const loadDrives = async () => {
    setLoadingDrives(true);
    setError("");
    try {
      const list = await fetchStorageDrives();
      setDrives(list);
      setSelectedDrive((cur) =>
        list.some((d) => d.driveLetter === cur)
          ? cur
          : (list.find((d) => d.driveLetter === "C:") || list[0])?.driveLetter || ""
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingDrives(false);
    }
  };

  const loadCleanupPreview = async () => {
    setCleanupLoading(true);
    setError("");
    try {
      setCleanupPreview(await fetchCleanupPreview());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCleanupLoading(false);
    }
  };

  const loadMonitorData = async (drive: string) => {
    if (!drive) return;
    try {
      const [m, a] = await Promise.all([fetchStorageMonitorStatus(), fetchStorageActivity(drive, 150)]);
      setMonitors(m);
      setActivity(a);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void loadDrives();
  }, []);

  useEffect(() => {
    if (subTab === "cleanup") void loadCleanupPreview();
    if (subTab === "monitor" && selectedDrive) void loadMonitorData(selectedDrive);
  }, [subTab, selectedDrive]);

  const isMonitoring = monitors.some((m) => m.driveLetter === selectedDrive && m.running);

  useEffect(() => {
    if (!isMonitoring || !selectedDrive) return;
    const timer = window.setInterval(() => void loadMonitorData(selectedDrive), 8000);
    return () => window.clearInterval(timer);
  }, [isMonitoring, selectedDrive]);

  const runScan = async () => {
    if (!selectedDrive) return;
    setScanning(true);
    setError("");
    try {
      setScan(await scanLargestFiles(selectedDrive));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setScanning(false);
    }
  };

  const handleCleanup = async () => {
    if (selectedTargets.length === 0) return;
    setCleaning(true);
    setError("");
    setCleanupResult(null);
    try {
      const res = await runSafeCleanup(selectedTargets);
      setCleanupResult(res);
      await Promise.all([loadCleanupPreview(), loadDrives()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCleaning(false);
    }
  };

  const handleToggleHiber = async (enable: boolean) => {
    setHiberBusy(true);
    setError("");
    try {
      await toggleHibernation(enable);
      await Promise.all([loadCleanupPreview(), loadDrives()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setHiberBusy(false);
    }
  };

  const handleToggleMonitor = async () => {
    if (!selectedDrive) return;
    setMonitorBusy(true);
    setError("");
    try {
      if (isMonitoring) await stopStorageMonitor(selectedDrive);
      else await startStorageMonitor(selectedDrive);
      await loadMonitorData(selectedDrive);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setMonitorBusy(false);
    }
  };

  const exportCsv = () => {
    if (!scan) return;
    const rows: Array<Array<string | number>> = [
      ["Trust Key Storage Report", new Date().toLocaleString()],
      ["Drive", scan.driveLetter],
      ["Files Scanned", scan.scannedFiles],
      [],
      ["Space Consumers Explanation"],
      ["Category", "Path", "Size", "Safety", "Reason"],
      ...scan.categories.map((c) => {
        const exp = SPACE_EXPLANATIONS[c.explanationKey] || SPACE_EXPLANATIONS.general_file;
        return [lang === "ar" ? exp.titleAr : exp.titleEn, c.path, fmtBytes(c.sizeBytes), c.safety, lang === "ar" ? exp.descAr : exp.descEn];
      }),
      [],
      ["Largest Files"],
      ["Size", "Path", "Category"],
      ...scan.files.map((f) => [fmtBytes(f.sizeBytes), f.path, f.explanationKey || ""]),
    ];
    const csv = rows.map((r) => r.map((v) => '"' + String(v ?? "").replace(/"/g, '""') + '"').join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `TrustKey_Storage_${scan.driveLetter.replace(":", "")}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  };

  const safetyBadge = (safety?: string) => {
    if (safety === "safe") {
      return (
        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
          {t("آمن للتنظيف", "Safe to clean")}
        </span>
      );
    }
    if (safety === "system") {
      return (
        <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-300">
          {t("ملف نظام حساس", "System critical")}
        </span>
      );
    }
    return (
      <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
        {t("راجع قبل الحذف", "Review first")}
      </span>
    );
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-100">
            <HardDrive className="h-5 w-5 text-emerald-400" />
            {t("تحليل مساحة القرص والتنظيف الآمن", "Smart Storage Analyzer & Safe Cleanup")}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {t(
              "يعرفك إيه الملفات والمجلدات اللي بتسحب مساحة بارتيشن النسخة C: وسبب استهلاكها، ويوفر تنظيفًا آمنًا بدون لمس ملفاتك.",
              "Reveals why drive C: is filling up with clear explanations, lists the largest files/folders, and safely reclaims junk space."
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-slate-900 p-1">
          {[
            { id: "analyze" as const, ar: "تحليل المساحة (لماذا تمتلئ؟)", en: "Space Analyzer" },
            { id: "cleanup" as const, ar: "التنظيف الآمن", en: "Safe Cleanup" },
            { id: "monitor" as const, ar: "مراقبة المساحة المباشرة", en: "Live Monitor" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                subTab === item.id ? "bg-emerald-500/20 text-emerald-300" : "text-slate-400 hover:text-slate-100"
              }`}
            >
              {t(item.ar, item.en)}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}

      {/* Drive Cards */}
      {drives.length > 0 && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {drives.map((d) => (
            <div
              key={d.driveLetter}
              onClick={() => setSelectedDrive(d.driveLetter)}
              className={`cursor-pointer rounded-2xl border p-4 transition ${
                selectedDrive === d.driveLetter
                  ? "border-cyan-500/50 bg-slate-900"
                  : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-100">
                  {d.driveLetter} <span className="font-normal text-slate-400">{d.label}</span>
                </span>
                <span className={`text-xs font-bold ${d.usagePercent >= 90 ? "text-rose-400" : d.usagePercent >= 75 ? "text-amber-400" : "text-emerald-400"}`}>
                  {d.usagePercent}%
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full ${d.usagePercent >= 90 ? "bg-rose-500" : d.usagePercent >= 75 ? "bg-amber-500" : "bg-cyan-500"}`}
                  style={{ width: `${d.usagePercent}%` }}
                />
              </div>
              <div className="mt-2 flex justify-between text-[11px] text-slate-400">
                <span>{t("مستخدم:", "Used:")} {fmtBytes(d.usedBytes)}</span>
                <span>{t("متاح:", "Free:")} {fmtBytes(d.freeBytes)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUBTAB 1: Space Analyzer */}
      {subTab === "analyze" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedDrive}
                onChange={(e) => setSelectedDrive(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
              >
                {drives.map((d) => (
                  <option key={d.driveLetter} value={d.driveLetter}>
                    {d.driveLetter} — {d.label} ({fmtBytes(d.totalBytes)})
                  </option>
                ))}
              </select>
              <button
                onClick={() => void runScan()}
                disabled={!selectedDrive || scanning || loadingDrives}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
              >
                {scanning ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                {scanning ? t("جارٍ تحليل القرص...", "Analyzing drive...") : t("تحليل استهلاك المساحة وأكبر الملفات", "Analyze Space & Largest Files")}
              </button>
            </div>
            <button
              onClick={exportCsv}
              disabled={!scan}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              {t("تصدير CSV", "Export CSV")}
            </button>
          </div>

          {scan && (
            <>
              {/* WHY IS C: FULL — Space-Hog Explanation Report */}
              {scan.categories.length > 0 && (
                <div className="space-y-3 rounded-2xl border border-cyan-500/25 bg-slate-900 p-5">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
                    <Info className="h-4 w-4 text-cyan-400" />
                    {t(`تقرير سبب امتلاء القرص ${scan.driveLetter}`, `Why is ${scan.driveLetter} Using Space?`)}
                  </h3>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {scan.categories.map((cat) => {
                      const exp = SPACE_EXPLANATIONS[cat.explanationKey] || SPACE_EXPLANATIONS.general_file;
                      return (
                        <div key={cat.id} className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-xs font-bold text-slate-100">{t(exp.titleAr, exp.titleEn)}</div>
                              <div className="mt-0.5 break-all font-mono text-[10px] text-slate-500" dir="ltr">{cat.path}</div>
                            </div>
                            <div className="text-end">
                              <div className="font-mono text-sm font-black text-cyan-300">{fmtBytes(cat.sizeBytes)}</div>
                              <div className="mt-1">{safetyBadge(cat.safety)}</div>
                            </div>
                          </div>
                          <p className="text-[11px] leading-5 text-slate-300">{t(exp.descAr, exp.descEn)}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Largest Files Table */}
              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 text-xs">
                  <span className="font-bold text-slate-100">
                    {t(`أكبر الملفات على القرص (${scan.files.length})`, `Largest Files Found (${scan.files.length})`)}
                  </span>
                  <span className="text-slate-400">
                    {t(`تم فحص ${scan.scannedFiles.toLocaleString()} ملف في ${scan.durationSeconds}ث`, `Scanned ${scan.scannedFiles.toLocaleString()} files in ${scan.durationSeconds}s`)}
                  </span>
                </div>
                <div className="max-h-96 overflow-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="sticky top-0 bg-slate-950 text-slate-400">
                      <tr>
                        <th className="px-3 py-2 text-start">{t("الحجم", "Size")}</th>
                        <th className="px-3 py-2 text-start">{t("المسار", "Path")}</th>
                        <th className="px-3 py-2 text-start">{t("التصنيف", "Classification")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {scan.files.map((f, i) => {
                        const exp = SPACE_EXPLANATIONS[f.explanationKey || "general_file"] || SPACE_EXPLANATIONS.general_file;
                        return (
                          <tr key={i} className="align-top">
                            <td className="whitespace-nowrap px-3 py-2 font-mono font-bold text-cyan-300">{fmtBytes(f.sizeBytes)}</td>
                            <td className="break-all px-3 py-2 font-mono text-[11px] text-slate-200" dir="ltr">{f.path}</td>
                            <td className="px-3 py-2">
                              <div className="flex flex-col items-start gap-1">
                                {safetyBadge(f.safety)}
                                <span className="text-[10px] text-slate-400">{t(exp.titleAr, exp.titleEn)}</span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Largest Folders & Recycle Bin */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
                  <div className="border-b border-slate-800 px-4 py-3 text-xs font-bold text-slate-100">
                    {t("أكبر المجلدات استهلاكًا للمساحة", "Largest Folders")}
                  </div>
                  <div className="max-h-72 overflow-auto">
                    <table className="w-full text-start text-[11px]">
                      <tbody className="divide-y divide-slate-800/60">
                        {scan.folders.slice(0, 60).map((f, i) => (
                          <tr key={i}>
                            <td className="break-all px-3 py-2 font-mono text-slate-200" dir="ltr">{f.path}</td>
                            <td className="whitespace-nowrap px-3 py-2 font-mono font-bold text-cyan-300">{fmtBytes(f.sizeBytes)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
                  <div className="border-b border-slate-800 px-4 py-3 text-xs font-bold text-slate-100">
                    {t(`سلة المحذوفات (${scan.recycleBinCount} عنصر — ${fmtBytes(scan.recycleBinKnownBytes)})`, `Recycle Bin (${scan.recycleBinCount} items — ${fmtBytes(scan.recycleBinKnownBytes)})`)}
                  </div>
                  <div className="max-h-72 overflow-auto">
                    {scan.recycleBinItems.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500">{t("سلة المحذوفات فارغة على هذا القرص.", "Recycle Bin is empty on this drive.")}</div>
                    ) : (
                      <table className="w-full text-start text-[11px]">
                        <tbody className="divide-y divide-slate-800/60">
                          {scan.recycleBinItems.map((item, i) => (
                            <tr key={i}>
                              <td className="whitespace-nowrap px-3 py-2 font-mono font-bold text-amber-300">{fmtBytes(item.sizeBytes)}</td>
                              <td className="break-all px-3 py-2 font-mono text-slate-200" dir="ltr">{item.path}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* SUBTAB 2: Safe Cleanup */}
      {subTab === "cleanup" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-slate-900 p-5">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-100">
                <Sparkles className="h-5 w-5 text-emerald-400" />
                {t("التنظيف الآمن للويندوز", "Safe Windows Junk & Cache Cleanup")}
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                {t(
                  "يمسح الملفات المؤقتة والكاش فقط — لا يلمس Documents أو Desktop أو الصور أو ملفاتك الشخصية نهائيًا.",
                  "Removes only temporary files and OS caches — never touches Documents, Desktop, Pictures, or personal files."
                )}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => void loadCleanupPreview()}
                disabled={cleanupLoading}
                className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200"
              >
                {t("تحديث الأحجام", "Recalculate")}
              </button>
              <button
                onClick={() => void handleCleanup()}
                disabled={cleaning || selectedTargets.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {cleaning ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                {cleaning ? t("جارٍ التنظيف...", "Cleaning...") : t("تنظيف العناصر المحددة", "Clean Selected")}
              </button>
            </div>
          </div>

          {cleanupResult && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 text-xs text-emerald-200">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                {t(`تم تحرير ${fmtBytes(cleanupResult.totalFreedBytes)} بنجاح!`, `Reclaimed ${fmtBytes(cleanupResult.totalFreedBytes)} successfully!`)}
              </div>
              <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {cleanupResult.results.map((r) => (
                  <div key={r.id} className="rounded bg-slate-950/60 px-2.5 py-1.5 text-[11px]">
                    <strong>{t(CLEANUP_LABELS[r.id]?.ar || r.id, CLEANUP_LABELS[r.id]?.en || r.id)}:</strong>{" "}
                    {fmtBytes(r.freedBytes)} ({r.status}{r.message ? ` — ${r.message}` : ""})
                  </div>
                ))}
              </div>
            </div>
          )}

          {cleanupPreview && (
            <>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {cleanupPreview.items.map((item) => {
                  const lbl = CLEANUP_LABELS[item.id];
                  const checked = selectedTargets.includes(item.id);
                  const disabled = item.supported === false;
                  return (
                    <label
                      key={item.id}
                      className={`flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-4 transition ${
                        checked ? "border-emerald-500/40 bg-emerald-950/15" : "border-slate-800 bg-slate-900"
                      } ${disabled ? "opacity-50" : ""}`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={(e) => {
                            setSelectedTargets((prev) =>
                              e.target.checked ? [...prev, item.id] : prev.filter((x) => x !== item.id)
                            );
                          }}
                          className="mt-0.5 h-4 w-4 accent-emerald-400"
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-100">{t(lbl?.ar || item.id, lbl?.en || item.id)}</div>
                          <div className="mt-0.5 text-[11px] text-slate-400">{t(lbl?.descAr || "", lbl?.descEn || "")}</div>
                          <div className="mt-1 font-mono text-[10px] text-slate-500" dir="ltr">{item.path}</div>
                        </div>
                      </div>
                      <span className="whitespace-nowrap font-mono text-xs font-bold text-emerald-300">
                        {item.id === "winsxs_cleanup" ? "DISM" : fmtBytes(item.sizeBytes)}
                      </span>
                    </label>
                  );
                })}
              </div>

              {/* Hibernation toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/25 bg-slate-900 p-4">
                <div className="flex items-start gap-3">
                  <Power className="mt-0.5 h-5 w-5 text-amber-400" />
                  <div>
                    <div className="text-xs font-bold text-slate-100">
                      {t("ملف السبات (hiberfil.sys)", "Windows Hibernation File (hiberfil.sys)")} —{" "}
                      <span className="text-amber-300">
                        {cleanupPreview.hibernation.enabled
                          ? t(`مفعّل (${fmtBytes(cleanupPreview.hibernation.sizeBytes)})`, `Enabled (${fmtBytes(cleanupPreview.hibernation.sizeBytes)})`)
                          : t("معطّل (لا يستهلك مساحة)", "Disabled (0 B)")}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {t(
                        "تعطيل السبات يحرر مساحة كبيرة فورًا من قرص C: ويمكن إعادة تفعيله في أي وقت.",
                        "Disabling hibernation immediately reclaims gigabytes on C: and can be re-enabled anytime."
                      )}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => void handleToggleHiber(!cleanupPreview.hibernation.enabled)}
                  disabled={hiberBusy || !cleanupPreview.isAdmin}
                  className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/20 disabled:opacity-40"
                >
                  {cleanupPreview.hibernation.enabled ? t("إيقاف السبات وتوفير المساحة", "Disable Hibernation") : t("إعادة تفعيل السبات", "Enable Hibernation")}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* SUBTAB 3: Live Storage Monitor */}
      {subTab === "monitor" && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Activity className="h-4 w-4 text-cyan-400" />
                {t(`مراقب نشاط المساحة للقرص ${selectedDrive || "C:"}`, `Live Storage Activity Monitor (${selectedDrive || "C:"})`)}
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                {t(
                  "يرصد أي ملف يُنشأ أو يكبر حجمه وتغيّر المساحة المتاحة كل دقيقة لمعرفة ما الذي يلتهم الهارد.",
                  "Tracks newly created/growing files and minute-by-minute free space deltas to pinpoint what eats disk space."
                )}
              </p>
            </div>
            <button
              onClick={() => void handleToggleMonitor()}
              disabled={!selectedDrive || monitorBusy}
              className={`rounded-xl px-4 py-2 text-xs font-bold ${
                isMonitoring
                  ? "border border-rose-500/40 bg-rose-500/15 text-rose-200"
                  : "bg-emerald-500 text-slate-950"
              }`}
            >
              {isMonitoring ? t("إيقاف المراقبة", "Stop Monitoring") : t("بدء مراقبة القرص", "Start Monitoring")}
            </button>
          </div>

          <div className="max-h-96 overflow-auto rounded-xl border border-slate-800 bg-slate-950">
            {activity.length === 0 ? (
              <div className="p-5 text-xs text-slate-500">{t("لا توجد أحداث مسجلة بعد. ابدأ المراقبة لتتبع تغيرات المساحة.", "No events recorded yet. Start monitoring to track storage changes.")}</div>
            ) : (
              <table className="w-full text-start text-[11px]">
                <thead className="sticky top-0 bg-slate-900 text-slate-400">
                  <tr>
                    <th className="px-3 py-2 text-start">{t("الوقت", "Time")}</th>
                    <th className="px-3 py-2 text-start">{t("الحدث", "Event")}</th>
                    <th className="px-3 py-2 text-start">{t("المسار / التفاصيل", "Path / Details")}</th>
                    <th className="px-3 py-2 text-start">{t("الحجم", "Size")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {activity.map((ev) => (
                    <tr key={ev.id}>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-500">{new Date(ev.timestamp).toLocaleTimeString()}</td>
                      <td className="whitespace-nowrap px-3 py-2 font-semibold text-cyan-300">{ev.eventType}</td>
                      <td className="break-all px-3 py-2 font-mono text-slate-300" dir="ltr">{ev.path || ev.message || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-slate-200">
                        {typeof ev.deltaBytes === "number" ? fmtBytes(Math.abs(ev.deltaBytes)) : typeof ev.sizeBytes === "number" ? fmtBytes(ev.sizeBytes) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
