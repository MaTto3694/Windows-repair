import React, { useEffect, useState } from "react";
import { Check, Clock, Globe, Info, Save, Settings, ShieldCheck, Thermometer, Wrench } from "lucide-react";
import { useI18n } from "../i18n";
import { fetchSettings, updateSettings } from "../services/api";
import { AppSettings } from "../types";

export const SettingsView: React.FC = () => {
  const { setLang, t } = useI18n();
  const [settings, setSettings] = useState<AppSettings>({
    language: "ar",
    commandTimeoutSec: 900,
    thermalCutoffC: 90,
    requireConfirmation: true,
    logRetentionDays: 30,
    autoCreateRestorePoint: true,
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetchSettings()
      .then((data) => setSettings(data))
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setError("");
    try {
      const updated = await updateSettings(settings);
      setSettings(updated);
      setLang(updated.language);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-bold text-slate-100">
          <Settings className="h-5 w-5 text-cyan-400" />
          {t("إعدادات التطبيق والأمان", "Application & Safety Settings")}
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          {t(
            "جميع الإعدادات تُحفظ فعليًا في ملف settings.json وتُطبّق مباشرة على السيرفر والواجهة.",
            "All settings persist to settings.json and are actively enforced by the local backend."
          )}
        </p>
      </div>

      {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}

      <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-6">
        {/* Language */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-start gap-2.5">
            <Globe className="mt-0.5 h-4 w-4 text-cyan-400" />
            <div>
              <div className="text-xs font-bold text-slate-100">{t("لغة الواجهة والتقارير", "Interface & Report Language")}</div>
              <div className="text-[11px] text-slate-400">{t("يدعم العربية (RTL) والإنجليزية (LTR) بالكامل.", "Full Arabic (RTL) and English (LTR) support.")}</div>
            </div>
          </div>
          <select
            value={settings.language}
            onChange={(e) => setSettings((s) => ({ ...s, language: e.target.value as "ar" | "en" }))}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
          >
            <option value="ar">العربية (Arabic - RTL)</option>
            <option value="en">English (LTR)</option>
          </select>
        </div>

        {/* Thermal Cutoff */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-start gap-2.5">
            <Thermometer className="mt-0.5 h-4 w-4 text-rose-400" />
            <div>
              <div className="text-xs font-bold text-slate-100">{t("حد الإيقاف الحراري التلقائي لاختبار الضغط (°C)", "Stress Test Thermal Safety Cutoff (°C)")}</div>
              <div className="text-[11px] text-slate-400">{t("يتوقف اختبار الضغط تلقائيًا لحماية البروسيسور عند هذه الدرجة.", "Automatically halts stress tests if CPU hits this temperature (65–100°C).")}</div>
            </div>
          </div>
          <input
            type="number"
            min={65}
            max={100}
            value={settings.thermalCutoffC}
            onChange={(e) => setSettings((s) => ({ ...s, thermalCutoffC: Number(e.target.value) }))}
            className="w-24 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-rose-300"
          />
        </div>

        {/* Command Timeout */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 text-cyan-400" />
            <div>
              <div className="text-xs font-bold text-slate-100">{t("أقصى مهلة للأوامر الطويلة (ثانية)", "Maximum Command Timeout (Seconds)")}</div>
              <div className="text-[11px] text-slate-400">{t("تُطبّق على SFC و DISM و CHKDSK (بين 60 و 3600 ثانية).", "Applied to SFC, DISM, and CHKDSK commands (60–3600s).")}</div>
            </div>
          </div>
          <input
            type="number"
            min={60}
            max={3600}
            value={settings.commandTimeoutSec}
            onChange={(e) => setSettings((s) => ({ ...s, commandTimeoutSec: Number(e.target.value) }))}
            className="w-24 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-cyan-300"
          />
        </div>

        {/* Log Retention */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 text-emerald-400" />
            <div>
              <div className="text-xs font-bold text-slate-100">{t("مدة الاحتفاظ بالسجلات (أيام)", "Log Retention Period (Days)")}</div>
              <div className="text-[11px] text-slate-400">{t("يحذف السجلات الأقدم تلقائيًا عند الحفظ والتشغيل.", "Automatically prunes older .log files on save and startup.")}</div>
            </div>
          </div>
          <input
            type="number"
            min={1}
            max={365}
            value={settings.logRetentionDays}
            onChange={(e) => setSettings((s) => ({ ...s, logRetentionDays: Number(e.target.value) }))}
            className="w-24 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-emerald-300"
          />
        </div>

        {/* Checkboxes */}
        <label className="flex cursor-pointer items-center justify-between text-xs">
          <span className="font-semibold text-slate-200">
            {t("طلب نافذة تأكيد قبل العمليات الحساسة", "Require confirmation dialogs before sensitive operations")}
          </span>
          <input
            type="checkbox"
            checked={settings.requireConfirmation}
            onChange={(e) => setSettings((s) => ({ ...s, requireConfirmation: e.target.checked }))}
            className="h-4 w-4 accent-cyan-400"
          />
        </label>

        <div className="flex justify-end pt-2">
          <button
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-xs font-bold text-slate-950 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-50"
          >
            {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {saved ? t("تم الحفظ بنجاح!", "Settings Saved!") : t("حفظ الإعدادات", "Save Settings")}
          </button>
        </div>
      </div>

      {/* About Card */}
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white">
            <Wrench className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-100">Trust Key Windows Repair</h3>
            <p className="font-mono text-xs text-cyan-400">Version 2.0.0 · Windows 7 / 8 / 10 / 11 (x64 & x86 Legacy)</p>
          </div>
        </div>
        <p className="flex items-start gap-2 text-xs leading-5 text-slate-400">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
          <span>
            {t(
              "أداة صيانة وإصلاح محلية لا ترفع بياناتك للإنترنت، وتعتمد على أدوات مايكروسوفت الرسمية (SFC / DISM / CHKDSK / Robocopy / WMI / Windows Update API) مع مساعد حساسات الهاردوير المدمج.",
              "Local-first Windows repair and diagnostic toolkit powered by official Microsoft utilities (SFC, DISM, CHKDSK, Robocopy, WMI, Windows Update API) and the bundled native hardware sensor helper."
            )}
          </span>
        </p>
      </div>
    </div>
  );
};
