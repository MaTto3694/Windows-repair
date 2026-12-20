import React from "react";
import { CheckCircle2, ShieldAlert, X } from "lucide-react";
import { useI18n } from "../i18n";

interface AdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  onElevate: () => void;
}

export const AdminModal: React.FC<AdminModalProps> = ({ isOpen, onClose, onElevate }) => {
  const { t } = useI18n();
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <button
          onClick={onClose}
          className="absolute end-4 top-4 rounded-lg bg-slate-800/50 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
          <ShieldAlert className="h-6 w-6" />
        </div>

        <h3 className="mb-2 text-lg font-bold text-slate-100">
          {t("مطلوب صلاحيات المسؤول (Administrator)", "Administrator Privileges Required")}
        </h3>

        <p className="mb-4 text-xs leading-relaxed text-slate-400">
          {t(
            "إصلاح ملفات النظام (SFC/DISM)، قراءة حساسات حرارة البروسيسور المباشرة، تفعيل الشير، وتحديث التعريفات تتطلب تشغيل التطبيق كمسؤول.",
            "System file repair (SFC/DISM), direct CPU temperature sensors, network sharing setup, and driver installation require Administrator rights."
          )}
        </p>

        <div className="mb-6 space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            <span>{t("فحص وإصلاح SFC و DISM و CHKDSK", "SFC, DISM & CHKDSK system repairs")}</span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            <span>{t("قراءة حرارة المعالج والـ S.M.A.R.T بدقة", "Direct CPU thermal sensors & S.M.A.R.T")}</span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            <span>{t("إعدادات الشير والخدمات وتحديث التعريفات", "File sharing, Windows services & driver updates")}</span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-700"
          >
            {t("إلغاء", "Cancel")}
          </button>
          <button
            onClick={onElevate}
            className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:from-amber-400 hover:to-orange-500"
          >
            {t("إعادة التشغيل كمسؤول", "Restart as Administrator")}
          </button>
        </div>
      </div>
    </div>
  );
};
