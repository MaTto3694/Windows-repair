import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FolderOpen,
  Globe,
  Network,
  RefreshCw,
  Server,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  Wrench,
} from "lucide-react";
import { NETWORK_DIAGNOSES, useI18n } from "../i18n";
import {
  enableNetworkSharing,
  fetchNetworkDiagnostics,
  fetchNetworkSharingStatus,
  runNetworkRepair,
} from "../services/api";
import { NetworkDiagnostics, NetworkSharingActionResult, NetworkSharingStatus } from "../types";
import { ConfirmationModal } from "./ConfirmationModal";

type SubTab = "internet" | "sharing";

export const NetworkHubView: React.FC = () => {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<SubTab>("internet");

  // Internet Diagnostics & Repair
  const [diag, setDiag] = useState<NetworkDiagnostics | null>(null);
  const [diagLoading, setDiagLoading] = useState(true);
  const [repairBusy, setRepairBusy] = useState(false);
  const [disableProxy, setDisableProxy] = useState(false);
  const [confirmFullReset, setConfirmFullReset] = useState(false);
  const [repairSteps, setRepairSteps] = useState<
    Array<{ step: string; command: string; success: boolean; output: string }>
  >([]);
  const [rebootHint, setRebootHint] = useState(false);

  // Sharing state
  const [sharing, setSharing] = useState<NetworkSharingStatus | null>(null);
  const [sharingLoading, setSharingLoading] = useState(false);
  const [trustedConfirmed, setTrustedConfirmed] = useState(false);
  const [switchPublic, setSwitchPublic] = useState(true);
  const [sharingBusy, setSharingBusy] = useState(false);
  const [sharingResult, setSharingResult] = useState<NetworkSharingActionResult | null>(null);
  const [error, setError] = useState("");

  const loadDiagnostics = async () => {
    setDiagLoading(true);
    setError("");
    try {
      const data = await fetchNetworkDiagnostics();
      setDiag(data);
      setDisableProxy(data.proxyEnabled);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setDiagLoading(false);
    }
  };

  const loadSharing = async () => {
    setSharingLoading(true);
    setError("");
    try {
      setSharing(await fetchNetworkSharingStatus());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSharingLoading(false);
    }
  };

  useEffect(() => {
    void loadDiagnostics();
  }, []);

  useEffect(() => {
    if (subTab === "sharing" && !sharing) void loadSharing();
  }, [subTab]);

  const handleRepair = async (mode: "quick" | "full") => {
    setConfirmFullReset(false);
    setRepairBusy(true);
    setError("");
    setRepairSteps([]);
    setRebootHint(false);
    try {
      const res = await runNetworkRepair(mode, disableProxy);
      setRepairSteps(res.steps);
      setDiag(res.diagnostics);
      setRebootHint(res.rebootRecommended);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRepairBusy(false);
    }
  };

  const handleEnableSharing = async () => {
    if (!trustedConfirmed) return;
    setSharingBusy(true);
    setError("");
    setSharingResult(null);
    try {
      const res = await enableNetworkSharing(true, switchPublic);
      setSharingResult(res);
      await loadSharing();
      if (!res.success) setError(res.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSharingBusy(false);
    }
  };

  const diagInfo = diag ? NETWORK_DIAGNOSES[diag.diagnosisCode] || NETWORK_DIAGNOSES.ok : null;

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-100">
            <Network className="h-5 w-5 text-cyan-400" />
            {t("إصلاح الإنترنت ومشاركة الملفات على الشبكة", "Network Diagnostics, Repair & File Sharing")}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {t(
              "تشخيص سبب انقطاع الإنترنت وإصلاحه، وفتح وتشغيل الشير المحلي بين Windows 7 و 8 و 10 و 11.",
              "Diagnose and fix internet/DNS/Winsock problems and enable LAN file sharing across Windows 7, 8, 10, and 11."
            )}
          </p>
        </div>

        <div className="flex gap-1.5 rounded-xl border border-slate-800 bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => setSubTab("internet")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === "internet" ? "bg-cyan-500/20 text-cyan-300" : "text-slate-400 hover:text-slate-100"
            }`}
          >
            {t("فحص وإصلاح الإنترنت", "Internet Diagnostics & Repair")}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("sharing")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === "sharing" ? "bg-cyan-500/20 text-cyan-300" : "text-slate-400 hover:text-slate-100"
            }`}
          >
            {t("فتح الشير المحلي (LAN Sharing)", "LAN File Sharing")}
          </button>
        </div>
      </div>

      {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}

      {/* SUBTAB 1: Internet Diagnostics & Repair */}
      {subTab === "internet" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => void loadDiagnostics()}
              disabled={diagLoading}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${diagLoading ? "animate-spin text-cyan-400" : ""}`} />
              {t("إعادة فحص الشبكة", "Re-check Network")}
            </button>
          </div>

          {diag && diagInfo && (
            <div
              className={`flex items-start gap-3 rounded-2xl border p-4 text-xs ${
                diagInfo.severity === "ok"
                  ? "border-emerald-500/30 bg-emerald-950/20 text-emerald-200"
                  : diagInfo.severity === "warn"
                    ? "border-amber-500/30 bg-amber-950/20 text-amber-200"
                    : "border-rose-500/30 bg-rose-950/20 text-rose-200"
              }`}
            >
              {diagInfo.severity === "ok" ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              ) : (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              )}
              <div>
                <div className="font-bold">{t("التشخيص التلقائي للشبكة:", "Automatic Network Diagnosis:")}</div>
                <p className="mt-0.5">{t(diagInfo.ar, diagInfo.en)}</p>
              </div>
            </div>
          )}

          {/* Live Status Cards (no longer stuck on "Not queried"!) */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <div className="text-[11px] text-slate-400">{t("عنوان IPv4", "IPv4 Address")}</div>
              <div className="mt-1 font-mono text-sm font-bold text-slate-100" dir="ltr">
                {diag?.ipv4Address || "..."}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <div className="text-[11px] text-slate-400">{t("البوابة (Gateway)", "Default Gateway")}</div>
              <div className="mt-1 font-mono text-sm font-bold text-slate-100" dir="ltr">
                {diag?.gateway || "..."}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <div className="text-[11px] text-slate-400">{t("خوادم DNS", "DNS Servers")}</div>
              <div className="mt-1 font-mono text-xs font-bold text-slate-100" dir="ltr">
                {diag?.dnsServers.length ? diag.dnsServers.join(", ") : t("تلقائي", "Automatic")}
              </div>
              <div className={`mt-1 text-[10px] ${diag?.dnsWorking ? "text-emerald-400" : "text-rose-400"}`}>
                {diag?.dnsWorking ? t("ترجمة الأسماء تعمل", "DNS resolution OK") : t("فشل ترجمة DNS", "DNS lookup failed")}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <div className="text-[11px] text-slate-400">{t("الاتصال بالإنترنت", "Internet Reachability")}</div>
              <div
                className={`mt-1 flex items-center gap-1.5 text-sm font-bold ${
                  diag?.internetStatus === "Connected"
                    ? "text-emerald-400"
                    : diag?.internetStatus === "Limited"
                      ? "text-amber-400"
                      : "text-rose-400"
                }`}
              >
                <Globe className="h-4 w-4" />
                <span>
                  {diag?.internetStatus === "Connected"
                    ? t("متصل", "Connected")
                    : diag?.internetStatus === "Limited"
                      ? t("محدود", "Limited")
                      : t("غير متصل", "Offline")}
                </span>
              </div>
              {diag?.proxyEnabled && (
                <div className="mt-1 text-[10px] text-amber-300">Proxy: {diag.proxyServer || "Enabled"}</div>
              )}
            </div>
          </div>

          {/* Repair Actions */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Wifi className="h-4 w-4 text-cyan-400" />
                {t("إصلاح سريع للشبكة (بدون ريستارت)", "Quick Network Repair (No Reboot)")}
              </h3>
              <p className="text-xs text-slate-400">
                {t(
                  "ينظف كاش الـ DNS ويجدد عنوان الـ IP من الراوتر (flushdns + release + renew) ويعيد فحص الإنترنت فورًا.",
                  "Flushes DNS cache, releases & renews DHCP IP lease, and re-tests internet connectivity immediately."
                )}
              </p>
              {diag?.proxyEnabled && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-amber-300">
                  <input
                    type="checkbox"
                    checked={disableProxy}
                    onChange={(e) => setDisableProxy(e.target.checked)}
                    className="accent-amber-400"
                  />
                  {t("إيقاف إعدادات Proxy المفعلة في ويندوز", "Also disable Windows Proxy settings")}
                </label>
              )}
              <button
                onClick={() => void handleRepair("quick")}
                disabled={repairBusy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
              >
                {repairBusy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Wrench className="h-4 w-4" />}
                {t("تشغيل الإصلاح السريع", "Run Quick Network Repair")}
              </button>
            </div>

            <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-slate-900 p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <ShieldAlert className="h-4 w-4 text-amber-400" />
                {t("إعادة ضبط شاملة لبروتوكول الشبكة (Winsock + TCP/IP)", "Full Network Stack Reset (Winsock + TCP/IP)")}
              </h3>
              <p className="text-xs text-slate-400">
                {t(
                  "يعيد بناء Winsock و TCP/IP بالكامل لحل الأعطال المستعصية (يتطلب صلاحيات مسؤول ويُنصح بإعادة التشغيل بعدها).",
                  "Rebuilds Winsock catalog and TCP/IP stack for stubborn connection failures (requires Admin & restart)."
                )}
              </p>
              <button
                onClick={() => setConfirmFullReset(true)}
                disabled={repairBusy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <ShieldAlert className="h-4 w-4" />
                {t("إعادة ضبط الشبكة بالكامل", "Run Full Stack Reset")}
              </button>
            </div>
          </div>

          {repairSteps.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-100">{t("نتائج خطوات إصلاح الشبكة", "Network Repair Results")}</h3>
                {rebootHint && (
                  <span className="rounded-full bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-300">
                    {t("يُنصح بإعادة تشغيل الجهاز لإتمام إعادة ضبط TCP/IP", "Restart PC to complete TCP/IP reset")}
                  </span>
                )}
              </div>
              {repairSteps.map((s, i) => (
                <div key={i} className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-200">{s.step}</span>
                    <span className={s.success ? "font-bold text-emerald-400" : "font-bold text-rose-400"}>
                      {s.success ? "OK" : "FAILED"}
                    </span>
                  </div>
                  {s.output && (
                    <pre dir="ltr" className="mt-1.5 max-h-24 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-slate-400">
                      {s.output}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: Cross-Version LAN File Sharing */}
      {subTab === "sharing" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => void loadSharing()}
              disabled={sharingLoading}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${sharingLoading ? "animate-spin text-cyan-400" : ""}`} />
              {t("فحص حالة الشير", "Check Sharing Status")}
            </button>
          </div>

          {sharing && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-[11px] text-slate-400">{t("اسم الكمبيوتر", "Computer Name")}</div>
                <div className="mt-1 font-mono text-sm font-bold text-slate-100" dir="ltr">{sharing.computerName}</div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-[11px] text-slate-400">{t("عناوين IP للشبكة المحلية", "LAN IPv4")}</div>
                <div className="mt-1 space-y-1">
                  {sharing.ipv4Addresses.map((ip) => (
                    <button
                      key={ip}
                      onClick={() => void navigator.clipboard.writeText(`\\\\${ip}`)}
                      className="flex items-center gap-1.5 font-mono text-xs font-bold text-cyan-300 hover:text-cyan-200"
                      dir="ltr"
                    >
                      \\{ip} <Copy className="h-3 w-3" />
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-[11px] text-slate-400">{t("نوع الشبكة الحالي", "Network Profile")}</div>
                <div className="mt-1 text-sm font-bold text-amber-300">{sharing.networkCategory}</div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="text-[11px] text-slate-400">{t("جدار الحماية", "Firewall Profiles")}</div>
                <div className="mt-1 text-[11px] text-slate-300">
                  Private: <strong>{sharing.firewallProfiles.private}</strong> · Domain: <strong>{sharing.firewallProfiles.domain}</strong>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 lg:col-span-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Share2 className="h-4 w-4 text-cyan-400" />
                {t("فتح وتشغيل الشير على الشبكة المحلية", "Enable LAN File Sharing & Discovery")}
              </div>
              <p className="text-xs leading-5 text-slate-400">
                {t(
                  "يشغّل خدمات LanmanServer و LanmanWorkstation و Function Discovery و SSDP، ويفتح منافذ SMB و Discovery على بروفايل Private/Domain فقط ليعمل الشير بين Win 7 و 8 و 10 و 11.",
                  "Starts SMB & Discovery services and opens scoped Private/Domain firewall rules for seamless Win 7/8/10/11 file sharing."
                )}
              </p>

              {sharing?.networkCategory.toLowerCase() === "public" && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3 text-xs text-cyan-200">
                  <input
                    type="checkbox"
                    checked={switchPublic}
                    onChange={(e) => setSwitchPublic(e.target.checked)}
                    className="mt-0.5 accent-cyan-400"
                  />
                  <span>
                    {t(
                      "الشبكة الحالية مضبوطة على Public — تحويلها تلقائيًا إلى Private (مطلوب لعمل الشير على شبكة المنزل/المكتب).",
                      "Active network is set to Public — automatically switch it to Private for this trusted LAN."
                    )}
                  </span>
                </label>
              )}

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={trustedConfirmed}
                  onChange={(e) => setTrustedConfirmed(e.target.checked)}
                  className="mt-0.5 accent-amber-400"
                />
                <span>
                  {t(
                    "أؤكد أن هذه شبكة منزلية أو مكتبية موثوقة وليست شبكة Wi-Fi عامة.",
                    "I confirm this is a trusted home or office LAN (not public Wi-Fi)."
                  )}
                </span>
              </label>

              <button
                onClick={() => void handleEnableSharing()}
                disabled={sharingBusy || !trustedConfirmed || !sharing?.isAdmin}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-3 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
              >
                {sharingBusy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                {t("فتح وتشغيل الشير الآن", "Enable File Sharing & Discovery")}
              </button>

              {sharingResult && (
                <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs">
                  <div className="font-bold text-slate-100">{sharingResult.message}</div>
                  {sharingResult.results.map((r, i) => (
                    <div key={i} className="flex items-center justify-between border-t border-slate-800/70 pt-1.5 text-[11px]">
                      <span className="text-slate-300">{r.name}</span>
                      <span className={r.status === "ERROR" ? "font-bold text-rose-400" : "font-bold text-emerald-400"}>{r.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 lg:col-span-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Server className="h-4 w-4 text-indigo-400" />
                {t("حالة خدمات الشير والمجلدات المشتركة", "Sharing Services & Active Shares")}
              </div>
              <div className="space-y-1.5">
                {(sharing?.services || []).map((s) => (
                  <div key={s.name} className="flex items-center justify-between rounded-lg bg-slate-950 px-3 py-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-200">{s.name}</div>
                      <div className="text-[10px] text-slate-500">{s.startupType}</div>
                    </div>
                    <span className={s.status === "Running" ? "font-bold text-emerald-400" : "font-bold text-amber-400"}>{s.status}</span>
                  </div>
                ))}
              </div>
              {sharing?.shares && sharing.shares.length > 0 && (
                <div className="border-t border-slate-800 pt-3">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-300">
                    <FolderOpen className="h-3.5 w-3.5 text-cyan-400" />
                    {t("المجلدات المشتركة حاليًا:", "Active Shared Folders:")}
                  </div>
                  <div className="space-y-1 text-[11px]">
                    {sharing.shares.map((sh, i) => (
                      <div key={i} className="rounded bg-slate-950 px-2.5 py-1.5 font-mono text-cyan-300" dir="ltr">
                        {sh.name} → {sh.path}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={confirmFullReset}
        title={t("تأكيد إعادة ضبط الشبكة بالكامل", "Confirm Full Network Stack Reset")}
        message={t(
          "سيتم تنفيذ netsh winsock reset و netsh int ip reset. سيحتاج الجهاز إلى إعادة تشغيل بعد الانتهاء.",
          "This runs netsh winsock reset and netsh int ip reset. A PC restart is recommended afterwards."
        )}
        confirmLabel={t("تنفيذ إعادة الضبط", "Reset Network Stack")}
        cancelLabel={t("إلغاء", "Cancel")}
        isDangerous
        onConfirm={() => void handleRepair("full")}
        onCancel={() => setConfirmFullReset(false)}
      />
    </div>
  );
};
