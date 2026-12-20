import React, { useEffect, useRef, useState } from "react";
import {
  Archive,
  CheckCircle2,
  History,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  Wifi,
} from "lucide-react";
import { useI18n } from "../i18n";
import {
  backupDrivers,
  cancelWhitelistedCommand,
  createRestorePoint,
  exportWifiProfiles,
  fetchBackupOverview,
  runFilesBackup,
  subscribeOperationStream,
} from "../services/api";
import { BackupOverview } from "../types";

export const BackupView: React.FC = () => {
  const { t } = useI18n();
  const [overview, setOverview] = useState<BackupOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Restore point
  const [rpDesc, setRpDesc] = useState("TrustKey_Manual_Backup");
  const [rpBusy, setRpBusy] = useState(false);

  // Files backup via Robocopy
  const [selectedFolders, setSelectedFolders] = useState<string[]>([]);
  const [customFolder, setCustomFolder] = useState("");
  const [destPath, setDestPath] = useState("D:\\TrustKey_Backup");
  const [filesBusy, setFilesBusy] = useState(false);
  const [backupLog, setBackupLog] = useState("");

  // Quick extras (Drivers + Wi-Fi)
  const [extraBusy, setExtraBusy] = useState<string | null>(null);
  const opIdRef = useRef<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchBackupOverview();
      setOverview(data);
      setSelectedFolders((prev) => (prev.length ? prev : data.userFolders.slice(0, 2).map((f) => f.path)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreateRestorePoint = async () => {
    setRpBusy(true);
    setError("");
    setMessage("");
    try {
      await createRestorePoint(rpDesc);
      setMessage(t("تم إنشاء نقطة استعادة للنظام بنجاح.", "System Restore Point created successfully."));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRpBusy(false);
    }
  };

  const handleRunFilesBackup = async () => {
    const sources = [...selectedFolders, ...(customFolder.trim() ? [customFolder.trim()] : [])];
    if (sources.length === 0) return;
    setFilesBusy(true);
    setError("");
    setMessage("");
    setBackupLog(t("جارٍ بدء النسخ الاحتياطي عبر Robocopy...\n", "Starting Robocopy backup...\n"));
    const opId = "bkp-" + Date.now().toString(36);
    opIdRef.current = opId;

    const unsub = subscribeOperationStream(opId, (evt) => {
      if ((evt.type === "stdout" || evt.type === "stderr") && evt.data) {
        setBackupLog((prev) => (prev + evt.data).slice(-40000));
      }
    });

    try {
      const res = await runFilesBackup(sources, destPath, opId);
      setMessage(
        res.success
          ? t(`اكتمل النسخ الاحتياطي بنجاح في ${res.destination}`, `Backup completed successfully to ${res.destination}`)
          : t("انتهى النسخ الاحتياطي مع بعض الملاحظات — راجع السجل.", "Backup finished with some issues — review log.")
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      unsub();
      opIdRef.current = null;
      setFilesBusy(false);
    }
  };

  const handleStopBackup = async () => {
    if (opIdRef.current) {
      await cancelWhitelistedCommand(opIdRef.current).catch(() => {});
    }
  };

  const handleQuickExtra = async (kind: "drivers" | "wifi") => {
    setExtraBusy(kind);
    setError("");
    setMessage("");
    try {
      if (kind === "drivers") {
        const res = await backupDrivers(destPath + "\\Drivers");
        setMessage(t(`تم حفظ التعريفات في ${res.destination}`, `Drivers exported to ${res.destination}`));
      } else {
        const res = await exportWifiProfiles(destPath + "\\WiFi");
        setMessage(t(`تم تصدير شبكات Wi-Fi في ${res.destination}`, `Wi-Fi profiles exported to ${res.destination}`));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setExtraBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-100">
            <Archive className="h-5 w-5 text-teal-400" />
            {t("النسخ الاحتياطي ونقاط استعادة النظام", "Backup & System Restore Points")}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {t(
              "احمِ نظامك وملفاتك قبل أي إصلاح أو فورمات: نقاط استعادة ويندوز، نسخ مجلداتك عبر Robocopy، وحفظ التعريفات وشبكات Wi-Fi.",
              "Protect your system before repairs: create Restore Points, back up personal folders via Robocopy, and export drivers & Wi-Fi."
            )}
          </p>
        </div>
        <button
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-cyan-400" : ""}`} />
          {t("تحديث", "Refresh")}
        </button>
      </div>

      {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}
      {message && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" /> {message}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* System Restore Points */}
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <History className="h-4 w-4 text-cyan-400" />
            {t("نقاط استعادة النظام (System Restore Points)", "Windows System Restore Points")}
          </h3>
          <div className="flex gap-2">
            <input
              type="text"
              value={rpDesc}
              onChange={(e) => setRpDesc(e.target.value)}
              placeholder="TrustKey_Manual_Backup"
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
            />
            <button
              onClick={() => void handleCreateRestorePoint()}
              disabled={rpBusy || !overview?.isAdmin}
              className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
            >
              {rpBusy ? "..." : t("إنشاء نقطة", "Create Point")}
            </button>
          </div>
          {!overview?.isAdmin && overview?.isWindows && (
            <p className="text-[11px] text-amber-300">{t("يتطلب صلاحيات مسؤول لإنشاء نقطة استعادة.", "Administrator rights required to create restore points.")}</p>
          )}
          <div className="max-h-52 space-y-1.5 overflow-auto">
            {!overview?.restorePoints.length ? (
              <div className="rounded-xl bg-slate-950 p-3 text-xs text-slate-500">
                {t("لا توجد نقاط استعادة مسجلة حاليًا.", "No existing restore points found.")}
              </div>
            ) : (
              overview.restorePoints.map((rp) => (
                <div key={rp.sequenceNumber} className="flex items-center justify-between rounded-xl bg-slate-950 px-3 py-2 text-xs">
                  <div>
                    <div className="font-semibold text-slate-200">{rp.description}</div>
                    <div className="font-mono text-[10px] text-slate-500">#{rp.sequenceNumber}</div>
                  </div>
                  <span className="font-mono text-[11px] text-cyan-300">{rp.creationTime}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* User Files Backup */}
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <ShieldCheck className="h-4 w-4 text-teal-400" />
            {t("نسخ احتياطي للملفات والمجلدات (Robocopy)", "User Files Backup (Robocopy)")}
          </h3>

          <div className="grid grid-cols-2 gap-2">
            {(overview?.userFolders || []).map((f) => {
              const checked = selectedFolders.includes(f.path);
              return (
                <label key={f.id} className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 p-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setSelectedFolders((prev) =>
                        e.target.checked ? [...prev, f.path] : prev.filter((x) => x !== f.path)
                      )
                    }
                    className="accent-teal-400"
                  />
                  <span className="truncate font-semibold text-slate-200">{f.name}</span>
                </label>
              );
            })}
          </div>

          <div className="space-y-2 text-xs">
            <input
              type="text"
              value={customFolder}
              onChange={(e) => setCustomFolder(e.target.value)}
              placeholder={t("مجلد إضافي اختياري (مثال: C:\\Work)", "Optional extra folder (e.g. C:\\Work)")}
              dir="ltr"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200"
            />
            <div>
              <label className="text-[11px] text-slate-400">{t("مسار الحفظ (قرص آخر أو هارد خارجي):", "Destination Folder (other drive / USB):")}</label>
              <input
                type="text"
                value={destPath}
                onChange={(e) => setDestPath(e.target.value)}
                dir="ltr"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-teal-300"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {filesBusy ? (
              <button
                onClick={() => void handleStopBackup()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white"
              >
                <Square className="h-4 w-4" />
                {t("إيقاف النسخ", "Stop Backup")}
              </button>
            ) : (
              <button
                onClick={() => void handleRunFilesBackup()}
                disabled={selectedFolders.length === 0 && !customFolder.trim()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-teal-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-teal-400 disabled:opacity-40"
              >
                <Play className="h-4 w-4" />
                {t("بدء نسخ المجلدات المحددة", "Backup Selected Folders")}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 border-t border-slate-800 pt-3">
            <button
              onClick={() => void handleQuickExtra("drivers")}
              disabled={extraBusy !== null}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              <Archive className="h-3.5 w-3.5 text-cyan-400" />
              {extraBusy === "drivers" ? "..." : t("نسخ التعريفات", "Backup Drivers")}
            </button>
            <button
              onClick={() => void handleQuickExtra("wifi")}
              disabled={extraBusy !== null}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              <Wifi className="h-3.5 w-3.5 text-amber-400" />
              {extraBusy === "wifi" ? "..." : t("تصدير شبكات Wi-Fi", "Export Wi-Fi Profiles")}
            </button>
          </div>
        </div>
      </div>

      {backupLog && (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
          <div className="border-b border-slate-800 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300">
            {t("سجل النسخ الاحتياطي المباشر", "Live Robocopy Backup Output")}
          </div>
          <pre dir="ltr" className="max-h-64 overflow-auto whitespace-pre-wrap p-4 font-mono text-[11px] text-teal-200">
            {backupLog}
          </pre>
        </div>
      )}
    </div>
  );
};
