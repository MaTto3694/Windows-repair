import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Flame,
  HardDrive,
  MemoryStick,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  Thermometer,
} from "lucide-react";
import { useI18n } from "../i18n";
import {
  fetchHardwareInfo,
  fetchSettings,
  fetchStressStatus,
  launchMemoryDiagnostic,
  startStressTest,
  stopStressTest,
} from "../services/api";
import { HardwareInfo, StressTestStatus } from "../types";

export const HardwareView: React.FC = () => {
  const { t } = useI18n();
  const [hw, setHw] = useState<HardwareInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Stress test configuration & status
  const [stress, setStress] = useState<StressTestStatus | null>(null);
  const [mode, setMode] = useState<"cpu" | "ram" | "both">("cpu");
  const [threads, setThreads] = useState(4);
  const [durationSec, setDurationSec] = useState(60);
  const [thermalCutoffC, setThermalCutoffC] = useState(90);
  const [ramMB, setRamMB] = useState(512);
  const [stressBusy, setStressBusy] = useState(false);

  const loadHardware = async () => {
    setLoading(true);
    setError("");
    try {
      const [info, st, settings] = await Promise.all([
        fetchHardwareInfo(),
        fetchStressStatus(),
        fetchSettings().catch(() => null),
      ]);
      setHw(info);
      setStress(st);
      if (info.cpu.logicalProcessors) setThreads(info.cpu.logicalProcessors);
      if (settings && settings.thermalCutoffC) setThermalCutoffC(settings.thermalCutoffC);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHardware();
  }, []);

  // Poll stress test every 1.5s while running
  useEffect(() => {
    if (!stress?.running) return;
    const timer = window.setInterval(async () => {
      try {
        const next = await fetchStressStatus();
        setStress(next);
        if (!next.running) void loadHardware();
      } catch {
        // ignore poll error
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [stress?.running]);

  const handleStartStress = async () => {
    setStressBusy(true);
    setError("");
    try {
      const next = await startStressTest({ mode, threads, durationSec, thermalCutoffC, ramMB });
      setStress(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStressBusy(false);
    }
  };

  const handleStopStress = async () => {
    setStressBusy(true);
    try {
      const next = await stopStressTest();
      setStress(next);
      void loadHardware();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStressBusy(false);
    }
  };

  const tempColor = (temp: number | null) => {
    if (temp === null) return "text-slate-400";
    if (temp >= 85) return "text-rose-400";
    if (temp >= 72) return "text-amber-400";
    return "text-emerald-400";
  };

  const renderVerdict = (verdict: StressTestStatus["verdict"]) => {
    if (!verdict || verdict === "running") return null;
    const map: Record<string, { ar: string; en: string; cls: string }> = {
      pass: {
        ar: "ممتاز — البروسيسور والتبريد مستقران تحت الضغط دون سخونة خطيرة أو اختناق حراري.",
        en: "PASS — CPU & cooling stayed stable under load with no dangerous heat or thermal throttling.",
        cls: "border-emerald-500/30 bg-emerald-950/25 text-emerald-200",
      },
      warning_hot: {
        ar: "تحذير سخونة — الحرارة اقتربت من حد الأمان. يُنصح بتنظيف المروحة أو تغيير المعجون الحراري.",
        en: "HIGH TEMP WARNING — Temperature approached safety limit. Consider cleaning fans or replacing thermal paste.",
        cls: "border-amber-500/30 bg-amber-950/25 text-amber-200",
      },
      throttling: {
        ar: "تم رصد اختناق حراري (Thermal Throttling) — البروسيسور خفّض سرعته بسبب الحرارة تحت الضغط.",
        en: "THERMAL THROTTLING DETECTED — CPU reduced clock speed under heavy load.",
        cls: "border-amber-500/40 bg-amber-950/30 text-amber-200",
      },
      thermal_cutoff: {
        ar: "إيقاف طوارئ حراري! وصلت الحرارة إلى حد الأمان المحدد وتم إيقاف الاختبار تلقائيًا لحماية الجهاز.",
        en: "THERMAL SAFETY CUTOFF — Temperature reached your safety threshold and the test stopped automatically.",
        cls: "border-rose-500/40 bg-rose-950/30 text-rose-200",
      },
      stopped: {
        ar: "تم إيقاف الاختبار يدويًا قبل اكتمال المدة.",
        en: "Stress test was stopped manually before completion.",
        cls: "border-slate-700 bg-slate-900 text-slate-200",
      },
    };
    const item = map[verdict];
    if (!item) return null;
    return <div className={`rounded-xl border p-3.5 text-xs font-semibold ${item.cls}`}>{t(item.ar, item.en)}</div>;
  };

  // Inline SVG live graph (CPU Load % + CPU Temp °C)
  const renderStressGraph = () => {
    const samples = stress?.samples || [];
    if (samples.length < 2) return null;
    const width = 640;
    const height = 160;
    const maxSec = Math.max(stress?.durationSec || 60, samples[samples.length - 1].elapsedSec, 15);
    const toX = (sec: number) => 36 + (sec / maxSec) * (width - 52);
    const toY = (val: number) => height - 22 - (Math.max(0, Math.min(110, val)) / 110) * (height - 34);

    const loadPts = samples.map((s) => `${toX(s.elapsedSec).toFixed(1)},${toY(s.cpuLoadPercent).toFixed(1)}`).join(" ");
    const tempSamples = samples.filter((s) => s.cpuTempC !== null);
    const tempPts = tempSamples
      .map((s) => `${toX(s.elapsedSec).toFixed(1)},${toY(s.cpuTempC || 0).toFixed(1)}`)
      .join(" ");
    const cutoffY = toY(stress?.thermalCutoffC || 90);

    return (
      <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>{t("الرسم المباشر للضغط والحرارة", "Live Load & Temperature Telemetry")}</span>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1 text-cyan-400">
              <span className="h-2 w-2 rounded-full bg-cyan-400" /> {t("ضغط CPU %", "CPU Load %")}
            </span>
            <span className="flex items-center gap-1 text-amber-400">
              <span className="h-2 w-2 rounded-full bg-amber-400" /> {t("الحرارة °C", "Temp °C")}
            </span>
            <span className="flex items-center gap-1 text-rose-400">
              <span className="h-0.5 w-3 bg-rose-500" /> {t(`حد الأمان ${stress?.thermalCutoffC}°C`, `Cutoff ${stress?.thermalCutoffC}°C`)}
            </span>
          </div>
        </div>
        <div dir="ltr">
          <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full">
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={v}>
              <line x1="36" y1={toY(v)} x2={width - 16} y2={toY(v)} stroke="#1e293b" strokeDasharray="3 3" />
              <text x="6" y={toY(v) + 4} fill="#64748b" fontSize="10">{v}</text>
            </g>
          ))}
          <line x1="36" y1={cutoffY} x2={width - 16} y2={cutoffY} stroke="#f43f5e" strokeWidth="1.5" strokeDasharray="6 4" />
          <polyline fill="none" stroke="#22d3ee" strokeWidth="2" points={loadPts} />
          {tempPts && <polyline fill="none" stroke="#fbbf24" strokeWidth="2.5" points={tempPts} />}
          </svg>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-100">
            <Cpu className="h-5 w-5 text-amber-400" />
            {t("فحص مكونات الجهاز، الحرارة، واختبار الضغط", "Hardware Health, Temperatures & Stress Test")}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {t(
              "تشخيص البروسيسور والرامات وحالة الهارد S.M.A.R.T مع اختبار ضغط آمن بحماية حرارية تلقائية.",
              "Inspect CPU, RAM modules, S.M.A.R.T disk health, live temperatures, and run a thermally protected stress test."
            )}
          </p>
        </div>
        <button
          onClick={() => void loadHardware()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-cyan-400" : ""}`} />
          {t("تحديث القراءات", "Refresh Telemetry")}
        </button>
      </div>

      {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}

      {hw?.sensorNote && (
        <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-300">
          <Thermometer className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
          <div>
            <span className="font-semibold text-cyan-300">{t("مصدر الحساسات:", "Sensor Source:")} {hw.sensorSource}</span>
            <span className="mx-2 text-slate-500">·</span>
            <span>{hw.sensorNote}</span>
          </div>
        </div>
      )}

      {hw && (
        <>
          {/* CPU + RAM + GPU Cards */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* CPU Card */}
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-bold text-slate-300">
                  <Cpu className="h-4 w-4 text-cyan-400" /> {t("البروسيسور (CPU)", "Processor (CPU)")}
                </span>
                <span className={`font-mono text-lg font-black ${tempColor(hw.cpu.tempC)}`}>
                  {hw.cpu.tempC !== null ? `${hw.cpu.tempC}°C` : "N/A"}
                </span>
              </div>
              <div className="text-sm font-bold text-slate-100">{hw.cpu.name}</div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-slate-950 p-2.5">
                  <div className="text-[10px] text-slate-500">{t("الأنوية / المسارات", "Cores / Threads")}</div>
                  <div className="font-bold text-slate-200">{hw.cpu.physicalCores}C / {hw.cpu.logicalProcessors}T</div>
                </div>
                <div className="rounded-lg bg-slate-950 p-2.5">
                  <div className="text-[10px] text-slate-500">{t("التردد الحالي", "Current Clock")}</div>
                  <div className="font-bold text-cyan-300">{hw.cpu.currentClockMHz || hw.cpu.baseClockMHz || "—"} MHz</div>
                </div>
                <div className="rounded-lg bg-slate-950 p-2.5">
                  <div className="text-[10px] text-slate-500">{t("نسبة الاستخدام", "CPU Load")}</div>
                  <div className="font-bold text-slate-200">{hw.cpu.loadPercent}%</div>
                </div>
                <div className="rounded-lg bg-slate-950 p-2.5">
                  <div className="text-[10px] text-slate-500">{t("اللوحة الأم", "Motherboard")}</div>
                  <div className="truncate font-bold text-slate-200" title={hw.motherboard}>{hw.motherboard}</div>
                </div>
              </div>
              {hw.cpu.coreTemps.length > 0 && (
                <div className="flex flex-wrap gap-1.5 text-[10px]">
                  {hw.cpu.coreTemps.map((ct, idx) => (
                    <span key={idx} className="rounded bg-slate-950 px-2 py-0.5 font-mono text-slate-300">
                      C{idx}: {ct}°C
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* RAM Card */}
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-bold text-slate-300">
                  <MemoryStick className="h-4 w-4 text-indigo-400" /> {t("الرامات (RAM)", "Memory (RAM)")}
                </span>
                <span className="font-mono text-sm font-bold text-indigo-300">
                  {hw.ram.usedGB} / {hw.ram.totalGB} GB ({hw.ram.usagePercent}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div className="h-full rounded-full bg-indigo-500" style={{ width: `${hw.ram.usagePercent}%` }} />
              </div>
              <div className="max-h-28 space-y-1.5 overflow-auto text-xs">
                {hw.ram.modules.length === 0 ? (
                  <div className="text-slate-500">{t("تفاصيل الشرائح غير متاحة على هذا النظام.", "Per-slot DIMM info unavailable.")}</div>
                ) : (
                  hw.ram.modules.map((m, i) => (
                    <div key={i} className="flex items-center justify-between rounded-lg bg-slate-950 px-2.5 py-1.5 text-[11px]">
                      <span className="font-semibold text-slate-200">{m.slot} · {m.capacityGB} GB</span>
                      <span className="font-mono text-slate-400">{m.speedMHz ? `${m.speedMHz} MHz` : ""} {m.manufacturer}</span>
                    </div>
                  ))
                )}
              </div>
              <div className="flex items-center justify-between pt-1 text-xs">
                <span className={hw.ram.memoryErrorsCount > 0 ? "text-rose-400 font-semibold" : "text-emerald-400"}>
                  {hw.ram.memoryErrorsCount > 0
                    ? t(`أخطاء ذاكرة مسجلة: ${hw.ram.memoryErrorsCount}`, `Memory errors logged: ${hw.ram.memoryErrorsCount}`)
                    : t("لا توجد أخطاء رامات مسجلة", "No memory errors logged")}
                </span>
                <button
                  onClick={() => void launchMemoryDiagnostic().catch((e) => setError(String(e)))}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                >
                  {t("فحص الرامات (mdsched)", "Windows Memory Test")}
                </button>
              </div>
            </div>

            {/* GPU & Fans Card */}
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-bold text-slate-300">
                  <Activity className="h-4 w-4 text-emerald-400" /> {t("كارت الشاشة والمراوح", "GPU & Cooling Fans")}
                </span>
                <span className={`font-mono text-lg font-black ${tempColor(hw.gpu.tempC)}`}>
                  {hw.gpu.tempC !== null ? `${hw.gpu.tempC}°C` : "—"}
                </span>
              </div>
              <div className="text-sm font-bold text-slate-100">{hw.gpu.name}</div>
              <div className="space-y-1.5 text-xs">
                {hw.fans.length === 0 ? (
                  <div className="rounded-lg bg-slate-950 p-3 text-[11px] text-slate-500">
                    {t("قراءات المراوح تتطلب دعم اللوحة الأم وتشغيل البرنامج كمسؤول.", "Fan RPM readings depend on motherboard sensors and Administrator privileges.")}
                  </div>
                ) : (
                  hw.fans.map((f, i) => (
                    <div key={i} className="flex items-center justify-between rounded-lg bg-slate-950 px-3 py-1.5">
                      <span className="text-slate-300">{f.name}</span>
                      <span className="font-mono font-bold text-cyan-300">{f.rpm} RPM</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Disks S.M.A.R.T Health */}
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <HardDrive className="h-4 w-4 text-emerald-400" />
              {t("حالة الأقراص الصلبة والـ SSD (S.M.A.R.T)", "Disk Drives & S.M.A.R.T Health")}
            </h3>
            {hw.disks.length === 0 ? (
              <p className="text-xs text-slate-500">{t("لم يتم استرجاع أقراص فعلية (تتطلب تشغيل التطبيق على Windows).", "No physical disks reported (requires Windows host).")}</p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {hw.disks.map((d) => (
                  <div key={d.index} className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-100">{d.model}</div>
                        <div className="text-[11px] text-slate-400">{d.mediaType} · {d.interfaceType} · {d.sizeGB} GB</div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          d.healthStatus === "Healthy"
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                            : d.healthStatus === "Warning"
                              ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                        }`}
                      >
                        {d.healthStatus === "Healthy" ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                        {d.healthStatus === "Healthy" ? t("سليم", "Healthy") : d.healthStatus === "Warning" ? t("تحذير", "Warning") : t("تلف متوقع!", "Critical!")}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                      <div className="rounded-lg bg-slate-900 p-2">
                        <div className="text-slate-500">{t("الحرارة", "Temp")}</div>
                        <div className={`font-bold ${tempColor(d.tempC)}`}>{d.tempC !== null ? `${d.tempC}°C` : "—"}</div>
                      </div>
                      <div className="rounded-lg bg-slate-900 p-2">
                        <div className="text-slate-500">{t("التآكل", "Wear")}</div>
                        <div className="font-bold text-slate-200">{d.wearPercent !== null ? `${d.wearPercent}%` : "—"}</div>
                      </div>
                      <div className="rounded-lg bg-slate-900 p-2">
                        <div className="text-slate-500">{t("Bad Sectors", "Reallocated")}</div>
                        <div className={`font-bold ${(d.reallocatedSectors || 0) > 0 ? "text-rose-400" : "text-emerald-400"}`}>
                          {d.reallocatedSectors !== null ? d.reallocatedSectors : "0 / N/A"}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900 p-2">
                        <div className="text-slate-500">{t("ساعات العمل", "Power-On")}</div>
                        <div className="font-bold text-slate-200">{d.powerOnHours !== null ? `${d.powerOnHours}h` : "—"}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Stress Test Section */}
      <div className="space-y-4 rounded-2xl border border-amber-500/25 bg-slate-900 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-100">
              <Flame className="h-5 w-5 text-amber-400" />
              {t("اختبار الضغط والحرارة (Stress Test)", "CPU & RAM Stress Test with Thermal Cutoff")}
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              {t(
                "يضغط على البروسيسور أو الرامات لقياس أقصى حرارة واستقرار التردد، ويتوقف تلقائيًا فور الوصول لحد الأمان الحراري.",
                "Applies controlled CPU/RAM load to measure peak temperature and clock stability, stopping immediately if thermal cutoff is reached."
              )}
            </p>
          </div>
          {stress?.running ? (
            <button
              onClick={() => void handleStopStress()}
              disabled={stressBusy}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-rose-500"
            >
              <Square className="h-4 w-4" />
              {t("إيقاف الضغط فورًا", "Emergency Stop")}
            </button>
          ) : (
            <button
              onClick={() => void handleStartStress()}
              disabled={stressBusy}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-orange-500 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {t("بدء اختبار الضغط", "Start Stress Test")}
            </button>
          )}
        </div>

        {/* Controls */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <label className="text-[11px] font-semibold text-slate-400">{t("نوع الاختبار", "Stress Mode")}</label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as any)}
              disabled={stress?.running}
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="cpu">{t("البروسيسور فقط (CPU)", "CPU Only")}</option>
              <option value="ram">{t("الرامات فقط (RAM)", "RAM Allocation")}</option>
              <option value="both">{t("البروسيسور + الرامات", "CPU + RAM Combined")}</option>
            </select>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <label className="text-[11px] font-semibold text-slate-400">
              {t(`المدة: ${durationSec} ثانية`, `Duration: ${durationSec}s`)}
            </label>
            <input
              type="range"
              min={15}
              max={300}
              step={15}
              value={durationSec}
              disabled={stress?.running}
              onChange={(e) => setDurationSec(Number(e.target.value))}
              className="mt-2 w-full accent-amber-400"
            />
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <label className="flex items-center gap-1 text-[11px] font-semibold text-rose-300">
              <ShieldAlert className="h-3.5 w-3.5" />
              {t(`إيقاف تلقائي عند: ${thermalCutoffC}°C`, `Thermal Cutoff: ${thermalCutoffC}°C`)}
            </label>
            <input
              type="range"
              min={70}
              max={100}
              step={1}
              value={thermalCutoffC}
              disabled={stress?.running}
              onChange={(e) => setThermalCutoffC(Number(e.target.value))}
              className="mt-2 w-full accent-rose-500"
            />
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <label className="text-[11px] font-semibold text-slate-400">
              {mode === "ram"
                ? t(`حجم الرام للاختبار: ${ramMB} MB`, `Test RAM: ${ramMB} MB`)
                : t(`عدد المسارات: ${threads}`, `CPU Threads: ${threads}`)}
            </label>
            {mode === "ram" ? (
              <input
                type="range"
                min={256}
                max={2048}
                step={256}
                value={ramMB}
                disabled={stress?.running}
                onChange={(e) => setRamMB(Number(e.target.value))}
                className="mt-2 w-full accent-indigo-400"
              />
            ) : (
              <input
                type="range"
                min={1}
                max={Math.max(1, hw?.cpu.logicalProcessors || 8)}
                value={threads}
                disabled={stress?.running}
                onChange={(e) => setThreads(Number(e.target.value))}
                className="mt-2 w-full accent-cyan-400"
              />
            )}
          </div>
        </div>

        {/* Live Stress Readout */}
        {stress && (stress.running || stress.samples.length > 0) && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl bg-slate-950 p-3">
                <div className="text-[10px] text-slate-500">{t("الوقت المنقضي", "Elapsed")}</div>
                <div className="font-mono text-base font-bold text-slate-100">{stress.elapsedSec}s / {stress.durationSec}s</div>
              </div>
              <div className="rounded-xl bg-slate-950 p-3">
                <div className="text-[10px] text-slate-500">{t("الحرارة الحالية", "Current Temp")}</div>
                <div className={`font-mono text-base font-bold ${tempColor(stress.currentTempC)}`}>
                  {stress.currentTempC !== null ? `${stress.currentTempC}°C` : "N/A"}
                </div>
              </div>
              <div className="rounded-xl bg-slate-950 p-3">
                <div className="text-[10px] text-slate-500">{t("أعلى حرارة (Peak)", "Peak Temp")}</div>
                <div className={`font-mono text-base font-bold ${tempColor(stress.peakTempC)}`}>
                  {stress.peakTempC !== null ? `${stress.peakTempC}°C` : "N/A"}
                </div>
              </div>
              <div className="rounded-xl bg-slate-950 p-3">
                <div className="text-[10px] text-slate-500">{t("أقصى ضغط CPU", "Peak CPU Load")}</div>
                <div className="font-mono text-base font-bold text-cyan-300">{stress.peakCpuLoad}%</div>
              </div>
              <div className="rounded-xl bg-slate-950 p-3">
                <div className="text-[10px] text-slate-500">{t("اختناق حراري", "Throttling")}</div>
                <div className={`text-sm font-bold ${stress.throttlingDetected ? "text-amber-400" : "text-emerald-400"}`}>
                  {stress.throttlingDetected ? t("تم رصده", "Detected") : t("لا يوجد", "None")}
                </div>
              </div>
            </div>

            {renderStressGraph()}
            {renderVerdict(stress.verdict)}
          </div>
        )}
      </div>
    </div>
  );
};
