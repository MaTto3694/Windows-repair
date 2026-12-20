import React, { useCallback, useEffect, useState } from "react";
import { BadgeCheck, CircleAlert, Clock3, KeyRound, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { useI18n } from "../i18n";
import {
  activateOffice,
  activateWindows,
  fetchActivationStatus,
  installOfficeKey,
  installWindowsKey,
} from "../services/api";
import { ActivationDetails, ActivationStatus } from "../types";

export const ActivationView: React.FC = () => {
  const { t } = useI18n();
  const [status, setStatus] = useState<ActivationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [operationOutput, setOperationOutput] = useState("");
  const [winKey, setWinKey] = useState("");
  const [officeKey, setOfficeKey] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setStatus(await fetchActivationStatus());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleActivate = async (product: "windows" | "office") => {
    setBusy(product);
    setError("");
    setOperationOutput("");
    try {
      const res = product === "windows" ? await activateWindows() : await activateOffice();
      setOperationOutput(res.output || res.message);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const handleInstallKey = async (product: "windows" | "office") => {
    const key = (product === "windows" ? winKey : officeKey).trim().toUpperCase();
    if (!key) return;
    setBusy(product + "-key");
    setError("");
    setOperationOutput("");
    try {
      const res = product === "windows" ? await installWindowsKey(key) : await installOfficeKey(key);
      setOperationOutput(res.output || res.message);
      if (product === "windows") setWinKey("");
      else setOfficeKey("");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const statusMeta = (st: ActivationDetails["status"]) => {
    const map: Record<ActivationDetails["status"], { ar: string; en: string; cls: string }> = {
      activated: { ar: "مفعّل بشكل رسمي", en: "Activated", cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" },
      expiring: { ar: "مفعّل (فترة محددة)", en: "Activated — Expiring", cls: "border-amber-500/30 bg-amber-500/10 text-amber-300" },
      not_activated: { ar: "غير مفعّل", en: "Not Activated", cls: "border-rose-500/30 bg-rose-500/10 text-rose-300" },
      mixed: { ar: "حالات ترخيص مختلطة", en: "Mixed License States", cls: "border-amber-500/30 bg-amber-500/10 text-amber-300" },
      unknown: { ar: "غير محدد", en: "Status Unclear", cls: "border-slate-700 bg-slate-800 text-slate-300" },
      unavailable: { ar: "غير متوفر / غير مثبّت", en: "Unavailable", cls: "border-slate-800 bg-slate-900 text-slate-400" },
    };
    return map[st];
  };

  const renderCard = (product: "windows" | "office", details?: ActivationDetails) => {
    const isWin = product === "windows";
    const item = details || { available: false, status: "unavailable" as const, message: "", output: "" };
    const meta = statusMeta(item.status);
    const keyVal = isWin ? winKey : officeKey;
    const setKeyVal = isWin ? setWinKey : setOfficeKey;

    return (
      <section key={product} className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex items-start gap-3">
          <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/10 p-3">
            {isWin ? <ShieldCheck className="h-5 w-5 text-cyan-300" /> : <KeyRound className="h-5 w-5 text-purple-300" />}
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-bold text-slate-100">
              {isWin ? t("تفعيل نظام ويندوز", "Windows Activation") : t("تفعيل مايكروسوفت أوفيس", "Microsoft Office Activation")}
            </h3>
            {item.productName && <p className="mt-0.5 text-xs font-semibold text-cyan-300">{item.productName}</p>}
            {item.partialKey && (
              <p className="mt-0.5 font-mono text-[11px] text-slate-400" dir="ltr">
                Key: XXXXX-XXXXX-XXXXX-XXXXX-{item.partialKey} {item.licenseChannel ? `· ${item.licenseChannel}` : ""}
              </p>
            )}
          </div>
        </div>

        <div className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${meta.cls}`}>
          {item.status === "activated" ? (
            <BadgeCheck className="h-4 w-4" />
          ) : item.status === "expiring" || item.status === "mixed" ? (
            <Clock3 className="h-4 w-4" />
          ) : (
            <CircleAlert className="h-4 w-4" />
          )}
          {t(meta.ar, meta.en)}
        </div>

        <p className="text-xs leading-5 text-slate-300">{item.message}</p>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void handleActivate(product)}
            disabled={loading || busy !== null || !item.available || item.status === "activated"}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
          >
            {busy === product ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            {t("محاولة التفعيل الرسمي", "Try Official Activation")}
          </button>
          <button
            onClick={() => void refresh()}
            disabled={loading || busy !== null}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {t("فحص الحالة", "Check Status")}
          </button>
        </div>

        {/* Enter Genuine Product Key */}
        <div className="space-y-2 border-t border-slate-800 pt-3">
          <label className="text-[11px] font-semibold text-slate-400">
            {t("إدخال مفتاح منتج شرعي (25 حرفًا):", "Install Genuine Product Key (25 characters):")}
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={keyVal}
              onChange={(e) => setKeyVal(e.target.value.toUpperCase())}
              placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
              dir="ltr"
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-cyan-300"
            />
            <button
              onClick={() => void handleInstallKey(product)}
              disabled={busy !== null || !keyVal.trim() || !item.available}
              className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40"
            >
              {busy === product + "-key" ? "..." : t("تثبيت المفتاح", "Apply Key")}
            </button>
          </div>
        </div>

        {item.output && (
          <details className="text-xs">
            <summary className="cursor-pointer text-slate-400 hover:text-slate-200">
              {t("عرض تفاصيل الترخيص الخام", "View diagnostic output")}
            </summary>
            <pre dir="ltr" className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
              {item.output}
            </pre>
          </details>
        )}
      </section>
    );
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-100">
            <KeyRound className="h-5 w-5 text-purple-400" />
            {t("فحص وتفعيل الويندوز والأوفيس", "Windows & Office Activation")}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {t(
              "يفحص حالة التفعيل بدقة عبر WMI (يدعم جميع لغات الويندوز)، ويستخدم أوامر مايكروسوفت الرسمية ومفاتيح الترخيص الشرعية فقط.",
              "Checks license status accurately across all Windows languages via WMI and activates using official Microsoft commands and genuine keys only."
            )}
          </p>
        </div>
        <button
          onClick={() => void refresh()}
          disabled={loading}
          className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-cyan-400" : ""}`} />
        </button>
      </div>

      {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}
      {operationOutput && (
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="mb-1 text-xs font-bold text-slate-200">{t("نتيجة التفعيل", "Activation Result")}</div>
          <pre dir="ltr" className="whitespace-pre-wrap font-mono text-xs text-cyan-300">{operationOutput}</pre>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {renderCard("windows", status?.windows)}
        {renderCard("office", status?.office)}
      </div>
    </div>
  );
};
