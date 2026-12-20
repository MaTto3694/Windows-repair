import React from "react";
import { Globe, RefreshCw, ShieldAlert, ShieldCheck, Wrench, Zap } from "lucide-react";
import { useI18n } from "../i18n";
import { SystemInfo, SystemStatusState } from "../types";

interface NavbarProps {
  systemInfo: SystemInfo | null;
  onRestartAdmin: () => void;
  onTriggerQuickRepair: () => void;
  onRefreshSystem: () => void;
  onToggleLanguage: () => void;
  refreshing?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  systemInfo,
  onRestartAdmin,
  onTriggerQuickRepair,
  onRefreshSystem,
  onToggleLanguage,
  refreshing,
}) => {
  const { lang, t } = useI18n();

  const renderStatusBadge = (status: SystemStatusState) => {
    if (status === "Healthy") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          {t("النظام سليم", "Healthy")}
        </span>
      );
    }
    if (status === "Critical") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-300">
          <span className="h-2 w-2 rounded-full bg-rose-400" />
          {t("حالة حرجة", "Critical")}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
        <span className="h-2 w-2 rounded-full bg-amber-400" />
        {t("يحتاج مراجعة", "Needs Attention")}
      </span>
    );
  };

  return (
    <header className="relative z-30 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3 sm:px-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/20 bg-gradient-to-br from-cyan-500 to-blue-600 shadow-lg shadow-cyan-500/10">
          <Wrench className="h-5 w-5 text-white" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base font-bold tracking-tight text-slate-100">
              {t("مركز Trust Key لإصلاح الويندوز", "Trust Key Windows Repair")}
            </h1>
            <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-cyan-400">
              v2.0 · Win 7/8/10/11
            </span>
          </div>
          <p className="hidden text-xs text-slate-400 sm:block">
            {t(
              "فحص وإصلاح نظام التشغيل، المكونات والحرارة، المساحة والتنظيف، الشبكة، التعريفات والنسخ الاحتياطي",
              "OS integrity repair, hardware & thermal stress testing, storage cleanup, network, drivers & backup"
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        {systemInfo && renderStatusBadge(systemInfo.systemHealth)}

        <button
          type="button"
          onClick={onToggleLanguage}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-500/40 hover:bg-slate-700"
          title={t("التبديل إلى الإنجليزية", "Switch to Arabic")}
        >
          <Globe className="h-3.5 w-3.5 text-cyan-400" />
          <span>{lang === "ar" ? "English" : "العربية"}</span>
        </button>

        <button
          type="button"
          onClick={onRefreshSystem}
          disabled={refreshing}
          className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
          title={t("تحديث بيانات الجهاز", "Refresh system info")}
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin text-cyan-400" : ""}`} />
        </button>

        {systemInfo &&
          (systemInfo.isAdmin ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              <span>{t("مسؤول (Admin)", "Administrator")}</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onRestartAdmin}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20"
            >
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              <span>{t("تشغيل كمسؤول", "Restart as Admin")}</span>
            </button>
          ))}

        <button
          type="button"
          onClick={onTriggerQuickRepair}
          className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-md shadow-cyan-500/20 transition hover:from-cyan-400 hover:to-blue-500"
        >
          <Zap className="h-3.5 w-3.5" />
          <span>{t("إصلاح سريع", "OS Repair")}</span>
        </button>
      </div>
    </header>
  );
};
