import React from "react";
import {
  Activity,
  Archive,
  Cpu,
  FileText,
  HardDrive,
  KeyRound,
  Laptop,
  Monitor,
  Network,
  RefreshCw,
  Shield,
  Sliders,
  Wifi,
  Wrench,
  Zap,
} from "lucide-react";
import { useI18n } from "../i18n";
import { NavigationTab, SystemInfo } from "../types";

interface DashboardViewProps {
  systemInfo: SystemInfo | null;
  onNavigate: (tab: NavigationTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ systemInfo, onNavigate }) => {
  const { t } = useI18n();

  if (!systemInfo) {
    return (
      <div className="flex h-full items-center justify-center gap-2 p-8 text-slate-400">
        <RefreshCw className="h-5 w-5 animate-spin text-cyan-400" />
        <span>{t("جارٍ تحميل بيانات الجهاز...", "Loading system metrics...")}</span>
      </div>
    );
  }

  const modules: Array<{
    tab: NavigationTab;
    titleAr: string;
    titleEn: string;
    descAr: string;
    descEn: string;
    accent: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    {
      tab: "repair",
      titleAr: "فحص وإصلاح نظام التشغيل",
      titleEn: "OS Integrity & File Repair",
      descAr: "يكتشف الملفات التالفة بالاسم والمسار، يصلحها عبر SFC و DISM و CHKDSK، ويعرض تقريرًا بما تم إصلاحه وما تبقى.",
      descEn: "Pinpoints corrupt OS files by path, repairs via SFC/DISM/CHKDSK with live streaming output and a clear report.",
      accent: "text-cyan-400 border-cyan-500/20 bg-cyan-500/10",
      icon: Wrench,
    },
    {
      tab: "hardware",
      titleAr: "فحص المكونات والحرارة والضغط",
      titleEn: "Hardware Health & Stress Test",
      descAr: "فحص المعالج والرامات وحالة الهارد S.M.A.R.T وقراءة الحرارة مع اختبار ضغط آمن وحماية تلقائية من السخونة.",
      descEn: "Inspect CPU, RAM modules, S.M.A.R.T disk health, live temperatures, and run a thermally protected stress test.",
      accent: "text-amber-400 border-amber-500/20 bg-amber-500/10",
      icon: Cpu,
    },
    {
      tab: "laptop",
      titleAr: "فحص اللاب المستعمل قبل الشراء",
      titleEn: "Used Laptop Pre-Purchase Check",
      descAr: "فحص صحة البطارية ودورات الشحن، الشاشة بكل الألوان، الكيبورد، السماعات والمايك، الكاميرا والتاتش باد والهارد.",
      descEn: "Test battery health & cycles, full-screen colors/dead pixels, keyboard, stereo audio/mic, webcam, touchpad & disk.",
      accent: "text-pink-400 border-pink-500/20 bg-pink-500/10",
      icon: Laptop,
    },
    {
      tab: "storage",
      titleAr: "تحليل مساحة النسخة C: والتنظيف",
      titleEn: "Storage Analyzer & Safe Cleanup",
      descAr: "يشرحلك إيه الملفات اللي بتسحب مساحة بارتيشن النسخة وليه، ويفرغ المساحة بأمان من غير لمس ملفاتك الشخصية.",
      descEn: "Explains why C: is filling up, lists largest files/folders and Recycle Bin, and safely cleans junk & caches.",
      accent: "text-emerald-400 border-emerald-500/20 bg-emerald-500/10",
      icon: HardDrive,
    },
    {
      tab: "network",
      titleAr: "إصلاح الإنترنت وفتح الشير المحلي",
      titleEn: "Network Repair & File Sharing",
      descAr: "تشخيص سبب انقطاع النت وإصلاحه، وفتح وتشغيل الشير بين Windows 7 و 8 و 10 و 11 بضغطة واحدة.",
      descEn: "Diagnose and repair internet/DNS/Winsock issues and enable cross-version LAN file sharing in one click.",
      accent: "text-blue-400 border-blue-500/20 bg-blue-500/10",
      icon: Network,
    },
    {
      tab: "drivers",
      titleAr: "فحص وتحديث التعريفات",
      titleEn: "Drivers Diagnostics & Updates",
      descAr: "اكتشاف الأجهزة التي بها أخطاء (العلامة الصفراء)، البحث وتثبيت تحديثات التعريفات الرسمية، وأخذ نسخة احتياطية.",
      descEn: "Detect error devices with explanations, search/install official Windows Update drivers, and back up drivers.",
      accent: "text-indigo-400 border-indigo-500/20 bg-indigo-500/10",
      icon: Sliders,
    },
    {
      tab: "activation",
      titleAr: "تفعيل الويندوز والأوفيس",
      titleEn: "Windows & Office Activation",
      descAr: "فحص حالة الترخيص بكل اللغات، التفعيل الرسمي بالترخيص المثبت، أو إدخال مفتاح منتج شرعي.",
      descEn: "Language-independent license status check, official activation, and genuine product key entry.",
      accent: "text-purple-400 border-purple-500/20 bg-purple-500/10",
      icon: KeyRound,
    },
    {
      tab: "backup",
      titleAr: "النسخ الاحتياطي ونقاط الاستعادة",
      titleEn: "Backup & Restore Points",
      descAr: "إنشاء نقاط استعادة النظام، نسخ مجلداتك المهمة عبر Robocopy بشريط تقدم حي، وحفظ التعريفات وشبكات Wi-Fi.",
      descEn: "Create System Restore Points, back up user folders with live Robocopy streaming, and export Wi-Fi & drivers.",
      accent: "text-teal-400 border-teal-500/20 bg-teal-500/10",
      icon: Archive,
    },
    {
      tab: "reports",
      titleAr: "التقرير الشامل وسجلات الفحص",
      titleEn: "Comprehensive Reports & Logs",
      descAr: "تقرير حقيقي مجمّع بكل نتائج الفحص والإصلاح جاهز للتصدير بصيغة HTML أو TXT أو JSON بالعربي أو الإنجليزي.",
      descEn: "Real aggregated report of all diagnostics and repairs exportable as HTML, TXT, or JSON in Arabic or English.",
      accent: "text-sky-400 border-sky-500/20 bg-sky-500/10",
      icon: FileText,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800/80 p-6 shadow-xl">
        <div className="pointer-events-none absolute -end-20 -top-20 h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl" />
        <div className="relative z-10 flex flex-col items-start justify-between gap-5 md:flex-row md:items-center">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-cyan-500/25 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-300">
              <Activity className="h-3.5 w-3.5" />
              {t("مركز صيانة وإصلاح ويندوز الشامل", "All-in-One Windows Repair & Diagnostics Hub")}
            </div>
            <h2 className="text-2xl font-black tracking-tight text-slate-100">{systemInfo.osVersion}</h2>
            <p className="mt-1 text-xs text-slate-400">
              {systemInfo.computerName ? `${systemInfo.computerName} · ` : ""}
              {systemInfo.processor} · {systemInfo.architecture}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={() => onNavigate("repair")}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:from-cyan-400 hover:to-blue-500"
            >
              <Zap className="h-4 w-4" />
              {t("ابدأ فحص وإصلاح النظام", "Start OS Scan & Repair")}
            </button>
            <button
              onClick={() => onNavigate("hardware")}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-100 transition hover:bg-slate-700"
            >
              <Cpu className="h-4 w-4 text-amber-400" />
              {t("فحص المكونات والحرارة", "Check Hardware & Temps")}
            </button>
          </div>
        </div>
      </div>

      {/* Live Key Metrics */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs text-slate-400">{t("إصدار النظام", "Windows Build")}</span>
            <Monitor className="h-4 w-4 text-blue-400" />
          </div>
          <div className="text-lg font-bold text-slate-100">{systemInfo.buildNumber || "—"}</div>
          <div className="mt-1 text-[11px] text-slate-400">{systemInfo.architecture}</div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs text-slate-400">{t("الذاكرة (RAM)", "Physical Memory")}</span>
            <Cpu className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="text-lg font-bold text-slate-100">{systemInfo.totalRam}</div>
          <div className="mt-2">
            <div className="mb-1 flex justify-between text-[11px] text-slate-400">
              <span>{t(`مستخدم ${systemInfo.ramUsagePercent}%`, `Used ${systemInfo.ramUsagePercent}%`)}</span>
              <span>{t(`متاح ${systemInfo.availableRam}`, `Free ${systemInfo.availableRam}`)}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="h-full rounded-full bg-indigo-500" style={{ width: `${systemInfo.ramUsagePercent}%` }} />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs text-slate-400">{t("بارتيشن النسخة (C:)", "System Drive (C:)")}</span>
            <HardDrive className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="text-lg font-bold text-slate-100">
            {systemInfo.diskInfo.freeSpace} {t("متاح", "Free")}
          </div>
          <div className="mt-2">
            <div className="mb-1 flex justify-between text-[11px] text-slate-400">
              <span>{t(`الإجمالي: ${systemInfo.diskInfo.totalSpace}`, `Total: ${systemInfo.diskInfo.totalSpace}`)}</span>
              <span className="text-emerald-400">{systemInfo.diskInfo.status}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full ${
                  systemInfo.diskInfo.usagePercent >= 90
                    ? "bg-rose-500"
                    : systemInfo.diskInfo.usagePercent >= 75
                      ? "bg-amber-500"
                      : "bg-emerald-500"
                }`}
                style={{ width: `${systemInfo.diskInfo.usagePercent}%` }}
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs text-slate-400">{t("الصلاحيات والاتصال", "Privileges & Internet")}</span>
            <Shield className="h-4 w-4 text-amber-400" />
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">{t("المسؤول:", "Admin:")}</span>
              <span className={`font-semibold ${systemInfo.isAdmin ? "text-emerald-400" : "text-amber-400"}`}>
                {systemInfo.isAdmin ? t("مفعّل (Admin)", "Elevated") : t("مستخدم عادي", "Standard User")}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">{t("الإنترنت:", "Internet:")}</span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  systemInfo.internetStatus === "Connected"
                    ? "text-emerald-400"
                    : systemInfo.internetStatus === "Limited"
                      ? "text-amber-400"
                      : "text-rose-400"
                }`}
              >
                <Wifi className="h-3.5 w-3.5" />
                {systemInfo.internetStatus === "Connected"
                  ? t("متصل", "Connected")
                  : systemInfo.internetStatus === "Limited"
                    ? t("محدود", "Limited")
                    : t("غير متصل", "Offline")}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* All 8 Core Tool Cards */}
      <div>
        <h3 className="mb-3 text-sm font-bold text-slate-200">
          {t("أدوات الفحص والإصلاح والصيانة", "Diagnostic, Repair & Maintenance Modules")}
        </h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {modules.map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.tab}
                type="button"
                onClick={() => onNavigate(m.tab)}
                className="group flex flex-col items-start rounded-2xl border border-slate-800 bg-slate-900 p-5 text-start transition hover:border-cyan-500/40 hover:bg-slate-800/70"
              >
                <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl border ${m.accent}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <h4 className="text-sm font-bold text-slate-100 group-hover:text-cyan-300">
                  {t(m.titleAr, m.titleEn)}
                </h4>
                <p className="mt-1.5 text-xs leading-5 text-slate-400">{t(m.descAr, m.descEn)}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
