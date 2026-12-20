import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  CloudDownload,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
} from "lucide-react";
import { DEVICE_ERROR_CODES, useI18n } from "../i18n";
import {
  backupDrivers,
  checkDriverUpdates,
  fetchDriversList,
  installDriverUpdates,
} from "../services/api";
import { DriverUpdateItem, InstalledDriver, ProblemDevice } from "../types";

export const DriversView: React.FC = () => {
  const { t } = useI18n();
  const [problemDevices, setProblemDevices] = useState<ProblemDevice[]>([]);
  const [drivers, setDrivers] = useState<InstalledDriver[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Official Windows Update Drivers
  const [updates, setUpdates] = useState<DriverUpdateItem[] | null>(null);
  const [selectedUpdateIds, setSelectedUpdateIds] = useState<string[]>([]);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [installingUpdates, setInstallingUpdates] = useState(false);
  const [updateMsg, setUpdateMsg] = useState("");

  // Backup drivers
  const [backupDest, setBackupDest] = useState("D:\\TrustKey_Drivers_Backup");
  const [backingUp, setBackingUp] = useState(false);
  const [backupMsg, setBackupMsg] = useState("");

  const loadDrivers = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchDriversList();
      setProblemDevices(data.problemDevices);
      setDrivers(data.drivers);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDrivers();
  }, []);

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    setError("");
    setUpdateMsg("");
    try {
      const found = await checkDriverUpdates();
      setUpdates(found);
      setSelectedUpdateIds(found.map((u) => u.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleInstallSelected = async () => {
    if (selectedUpdateIds.length === 0) return;
    setInstallingUpdates(true);
    setError("");
    setUpdateMsg("");
    try {
      const res = await installDriverUpdates(selectedUpdateIds);
      setUpdateMsg(res.message);
      await loadDrivers();
      setUpdates(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setInstallingUpdates(false);
    }
  };

  const handleBackupDrivers = async () => {
    setBackingUp(true);
    setError("");
    setBackupMsg("");
    try {
      const res = await backupDrivers(backupDest);
      setBackupMsg(t(`تم حفظ نسخة احتياطية للتعريفات في ${res.destination}`, `Drivers backed up to ${res.destination}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBackingUp(false);
    }
  };

  const filtered = drivers.filter((d) => {
    const q = search.toLowerCase();
    return (
      d.deviceName.toLowerCase().includes(q) ||
      d.deviceClass.toLowerCase().includes(q) ||
      d.provider.toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-100">
            <Sliders className="h-5 w-5 text-indigo-400" />
            {t("فحص وتحديث التعريفات (Drivers)", "Drivers Diagnostics, Official Updates & Backup")}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {t(
              "يكشف الأجهزة التي بها أعطال (العلامة الصفراء)، يبحث عن تحديثات التعريفات الرسمية عبر Windows Update، ويأخذ نسخة احتياطية قبل التحديث.",
              "Detects devices with errors, searches official Microsoft Windows Update drivers (Win 7/8/10/11), and backs up installed drivers."
            )}
          </p>
        </div>
        <button
          onClick={() => void loadDrivers()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-cyan-400" : ""}`} />
          {t("تحديث القائمة", "Refresh")}
        </button>
      </div>

      {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}

      {/* Problem Devices */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
          {problemDevices.length > 0 ? (
            <AlertTriangle className="h-4 w-4 text-amber-400" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          )}
          {t(`الأجهزة التي بها مشاكل في التعريف (${problemDevices.length})`, `Devices with Driver Problems (${problemDevices.length})`)}
        </h3>
        {problemDevices.length === 0 ? (
          <p className="mt-2 text-xs text-emerald-300">
            {t("لا توجد أجهزة بها علامة صفراء أو أخطاء في Device Manager.", "No devices with yellow warnings or errors detected in Device Manager.")}
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {problemDevices.map((dev, i) => {
              const explain = DEVICE_ERROR_CODES[dev.errorCode];
              return (
                <div key={i} className="rounded-xl border border-amber-500/30 bg-amber-950/15 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-amber-200">{dev.name}</span>
                    <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                      Error Code {dev.errorCode}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-300">
                    {explain ? t(explain.ar, explain.en) : t(`خطأ تعريف رقم ${dev.errorCode}`, `Device Manager error code ${dev.errorCode}`)}
                  </p>
                  <div className="mt-1 font-mono text-[10px] text-slate-500" dir="ltr">{dev.deviceId}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Windows Update Official Driver Search + Backup */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-indigo-500/25 bg-slate-900 p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <CloudDownload className="h-4 w-4 text-cyan-400" />
            {t("تحديث التعريفات الرسمية (Windows Update)", "Official Driver Updates (Windows Update)")}
          </h3>
          <p className="text-xs text-slate-400">
            {t(
              "يبحث في كتالوج مايكروسوفت الرسمي عن تعريفات أحدث وموقّعة لجهازك (يدعم Win 7 / 8 / 10 / 11).",
              "Queries Microsoft's official Windows Update catalog for signed driver updates for this PC."
            )}
          </p>
          <button
            onClick={() => void handleCheckUpdates()}
            disabled={checkingUpdates || installingUpdates}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            {checkingUpdates ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {checkingUpdates ? t("جارٍ البحث في Windows Update...", "Searching Windows Update...") : t("البحث عن تحديثات التعريفات", "Check for Official Driver Updates")}
          </button>

          {updateMsg && <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200">{updateMsg}</div>}

          {updates && (
            <div className="space-y-2 pt-2">
              {updates.length === 0 ? (
                <div className="rounded-xl bg-slate-950 p-3 text-xs text-emerald-300">
                  {t("جميع تعريفاتك محدّثة وفقًا لـ Windows Update.", "All drivers are up to date according to Windows Update.")}
                </div>
              ) : (
                <>
                  <div className="max-h-48 space-y-1.5 overflow-auto">
                    {updates.map((u) => (
                      <label key={u.id} className="flex cursor-pointer items-start gap-2 rounded-lg bg-slate-950 p-2.5 text-xs">
                        <input
                          type="checkbox"
                          checked={selectedUpdateIds.includes(u.id)}
                          onChange={(e) =>
                            setSelectedUpdateIds((prev) =>
                              e.target.checked ? [...prev, u.id] : prev.filter((x) => x !== u.id)
                            )
                          }
                          className="mt-0.5 accent-cyan-400"
                        />
                        <div>
                          <div className="font-bold text-slate-100">{u.title}</div>
                          <div className="text-[10px] text-slate-400">
                            {u.driverManufacturer} · {u.driverClass} · {u.driverVerDate}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                  <button
                    onClick={() => void handleInstallSelected()}
                    disabled={installingUpdates || selectedUpdateIds.length === 0}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {installingUpdates ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CloudDownload className="h-4 w-4" />}
                    {installingUpdates
                      ? t("جارٍ التنزيل والتثبيت...", "Downloading & Installing...")
                      : t(`تثبيت المحدد (${selectedUpdateIds.length})`, `Install Selected (${selectedUpdateIds.length})`)}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <Archive className="h-4 w-4 text-emerald-400" />
            {t("نسخة احتياطية للتعريفات المثبتة", "Backup Installed Drivers")}
          </h3>
          <p className="text-xs text-slate-400">
            {t(
              "تصدير جميع تعريفات الجهاز إلى مجلد تختاره قبل أي تحديث أو إعادة تثبيت ويندوز.",
              "Exports installed device drivers to a folder of your choice before updating or reinstalling Windows."
            )}
          </p>
          <input
            type="text"
            value={backupDest}
            onChange={(e) => setBackupDest(e.target.value)}
            dir="ltr"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-cyan-300"
          />
          <button
            onClick={() => void handleBackupDrivers()}
            disabled={backingUp}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
          >
            {backingUp ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />}
            {backingUp ? t("جارٍ النسخ الاحتياطي...", "Exporting drivers...") : t("حفظ نسخة احتياطية للتعريفات", "Export Drivers Backup")}
          </button>
          {backupMsg && <div className="rounded-xl bg-emerald-950/30 p-3 text-xs text-emerald-300">{backupMsg}</div>}
        </div>
      </div>

      {/* Installed Drivers Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-4">
          <span className="text-xs font-bold text-slate-100">
            {t(`التعريفات المثبتة (${filtered.length})`, `Installed Drivers (${filtered.length})`)}
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("ابحث باسم الجهاز أو الشركة...", "Search device, class, or provider...")}
            className="w-full max-w-xs rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
          />
        </div>
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-start text-xs">
            <thead className="sticky top-0 bg-slate-950 text-slate-400">
              <tr>
                <th className="px-3 py-2 text-start">{t("الجهاز", "Device")}</th>
                <th className="px-3 py-2 text-start">{t("الفئة", "Class")}</th>
                <th className="px-3 py-2 text-start">{t("الشركة", "Provider")}</th>
                <th className="px-3 py-2 text-start">{t("الإصدار والتاريخ", "Version / Date")}</th>
                <th className="px-3 py-2 text-start">{t("التوقيع", "Signed")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filtered.map((d, i) => (
                <tr key={i}>
                  <td className="px-3 py-2 font-semibold text-slate-100">{d.deviceName}</td>
                  <td className="px-3 py-2 text-slate-400">{d.deviceClass}</td>
                  <td className="px-3 py-2 text-slate-300">{d.provider}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-cyan-300" dir="ltr">
                    {d.version} {d.date ? `(${d.date})` : ""}
                  </td>
                  <td className="px-3 py-2">
                    {d.isSigned ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <ShieldCheck className="h-3.5 w-3.5" /> {t("موقّع", "Signed")}
                      </span>
                    ) : (
                      <span className="text-amber-400">{t("غير موقّع", "Unsigned")}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
