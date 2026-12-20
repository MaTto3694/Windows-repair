import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Battery,
  BatteryCharging,
  Camera,
  CheckCircle2,
  Download,
  HardDrive,
  Keyboard,
  Laptop,
  Maximize2,
  Mic,
  Monitor,
  MousePointer2,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Square,
  Volume2,
  XCircle,
} from "lucide-react";
import { useI18n } from "../i18n";
import {
  downloadReport,
  downloadWindowsBatteryReport,
  fetchBatteryHealth,
  fetchHardwareInfo,
  saveLaptopInspection,
} from "../services/api";
import { BatteryHealthInfo, HardwareInfo } from "../types";

type CheckTab = "summary" | "screen" | "keyboard" | "audio" | "extras";
type CheckVerdict = "untested" | "pass" | "fail";

interface KeyDef {
  code: string;
  label: string;
  w?: string;
}

const KEYBOARD_ROWS: KeyDef[][] = [
  [
    { code: "Escape", label: "Esc" },
    { code: "F1", label: "F1" },
    { code: "F2", label: "F2" },
    { code: "F3", label: "F3" },
    { code: "F4", label: "F4" },
    { code: "F5", label: "F5" },
    { code: "F6", label: "F6" },
    { code: "F7", label: "F7" },
    { code: "F8", label: "F8" },
    { code: "F9", label: "F9" },
    { code: "F10", label: "F10" },
    { code: "F11", label: "F11" },
    { code: "F12", label: "F12" },
    { code: "Delete", label: "Del" },
  ],
  [
    { code: "Backquote", label: "`" },
    { code: "Digit1", label: "1" },
    { code: "Digit2", label: "2" },
    { code: "Digit3", label: "3" },
    { code: "Digit4", label: "4" },
    { code: "Digit5", label: "5" },
    { code: "Digit6", label: "6" },
    { code: "Digit7", label: "7" },
    { code: "Digit8", label: "8" },
    { code: "Digit9", label: "9" },
    { code: "Digit0", label: "0" },
    { code: "Minus", label: "-" },
    { code: "Equal", label: "=" },
    { code: "Backspace", label: "Backspace", w: "min-w-[78px]" },
  ],
  [
    { code: "Tab", label: "Tab", w: "min-w-[56px]" },
    { code: "KeyQ", label: "Q" },
    { code: "KeyW", label: "W" },
    { code: "KeyE", label: "E" },
    { code: "KeyR", label: "R" },
    { code: "KeyT", label: "T" },
    { code: "KeyY", label: "Y" },
    { code: "KeyU", label: "U" },
    { code: "KeyI", label: "I" },
    { code: "KeyO", label: "O" },
    { code: "KeyP", label: "P" },
    { code: "BracketLeft", label: "[" },
    { code: "BracketRight", label: "]" },
    { code: "Backslash", label: "\\", w: "min-w-[52px]" },
  ],
  [
    { code: "CapsLock", label: "Caps", w: "min-w-[66px]" },
    { code: "KeyA", label: "A" },
    { code: "KeyS", label: "S" },
    { code: "KeyD", label: "D" },
    { code: "KeyF", label: "F" },
    { code: "KeyG", label: "G" },
    { code: "KeyH", label: "H" },
    { code: "KeyJ", label: "J" },
    { code: "KeyK", label: "K" },
    { code: "KeyL", label: "L" },
    { code: "Semicolon", label: ";" },
    { code: "Quote", label: "'" },
    { code: "Enter", label: "Enter", w: "min-w-[78px]" },
  ],
  [
    { code: "ShiftLeft", label: "Shift", w: "min-w-[82px]" },
    { code: "KeyZ", label: "Z" },
    { code: "KeyX", label: "X" },
    { code: "KeyC", label: "C" },
    { code: "KeyV", label: "V" },
    { code: "KeyB", label: "B" },
    { code: "KeyN", label: "N" },
    { code: "KeyM", label: "M" },
    { code: "Comma", label: "," },
    { code: "Period", label: "." },
    { code: "Slash", label: "/" },
    { code: "ShiftRight", label: "Shift", w: "min-w-[82px]" },
  ],
  [
    { code: "ControlLeft", label: "Ctrl", w: "min-w-[54px]" },
    { code: "MetaLeft", label: "Win" },
    { code: "AltLeft", label: "Alt" },
    { code: "Space", label: "Space", w: "min-w-[200px]" },
    { code: "AltRight", label: "Alt" },
    { code: "ControlRight", label: "Ctrl" },
    { code: "ArrowLeft", label: "←" },
    { code: "ArrowUp", label: "↑" },
    { code: "ArrowDown", label: "↓" },
    { code: "ArrowRight", label: "→" },
  ],
];

const NAV_AND_NUMPAD_KEYS: KeyDef[] = [
  { code: "Home", label: "Home" },
  { code: "End", label: "End" },
  { code: "PageUp", label: "PgUp" },
  { code: "PageDown", label: "PgDn" },
  { code: "Insert", label: "Ins" },
  { code: "PrintScreen", label: "PrtSc" },
  { code: "NumLock", label: "Num" },
  { code: "Numpad0", label: "Num0" },
  { code: "Numpad1", label: "Num1" },
  { code: "Numpad2", label: "Num2" },
  { code: "Numpad3", label: "Num3" },
  { code: "Numpad4", label: "Num4" },
  { code: "Numpad5", label: "Num5" },
  { code: "Numpad6", label: "Num6" },
  { code: "Numpad7", label: "Num7" },
  { code: "Numpad8", label: "Num8" },
  { code: "Numpad9", label: "Num9" },
  { code: "NumpadEnter", label: "NumEnt" },
];

const SCREEN_PATTERNS = [
  { id: "red", nameAr: "أحمر خالص (كشف البكسلات الميتة)", nameEn: "Pure Red (Dead Pixels)", bg: "#ff0000", darkText: false },
  { id: "green", nameAr: "أخضر خالص (كشف البكسلات العالقة)", nameEn: "Pure Green (Stuck Pixels)", bg: "#00ff00", darkText: true },
  { id: "blue", nameAr: "أزرق خالص (كشف البكسلات الميتة)", nameEn: "Pure Blue (Dead Pixels)", bg: "#0000ff", darkText: false },
  { id: "white", nameAr: "أبيض خالص (كشف البقع الصفراء والإضاءة)", nameEn: "Pure White (Uniformity & Spots)", bg: "#ffffff", darkText: true },
  { id: "black", nameAr: "أسود خالص (كشف التسريب الضوئي Backlight Bleed)", nameEn: "Pure Black (Backlight Bleed / IPS Glow)", bg: "#000000", darkText: false },
  { id: "gray", nameAr: "رمادي 50% (كشف التطبيع والخطوط)", nameEn: "50% Gray (Banding & Burn-in)", bg: "#808080", darkText: false },
  { id: "yellow", nameAr: "أصفر خالص", nameEn: "Pure Yellow", bg: "#ffff00", darkText: true },
  { id: "cyan", nameAr: "سماوي خالص (Cyan)", nameEn: "Pure Cyan", bg: "#00ffff", darkText: true },
  { id: "magenta", nameAr: "بنفسجي خالص (Magenta)", nameEn: "Pure Magenta", bg: "#ff00ff", darkText: false },
  {
    id: "gradient",
    nameAr: "تدرج الألوان والحدة (Color Bars)",
    nameEn: "Color Bars & Gradient",
    bg: "linear-gradient(90deg, #ff0000 0%, #ffff00 20%, #00ff00 40%, #00ffff 60%, #0000ff 80%, #ff00ff 100%)",
    darkText: false,
  },
];

export const LaptopCheckView: React.FC = () => {
  const { lang, t } = useI18n();
  const [tab, setTab] = useState<CheckTab>("summary");
  const [battery, setBattery] = useState<BatteryHealthInfo | null>(null);
  const [hw, setHw] = useState<HardwareInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savedBanner, setSavedBanner] = useState("");

  // Checklist verdicts
  const [screenVerdict, setScreenVerdict] = useState<CheckVerdict>("untested");
  const [keyboardVerdict, setKeyboardVerdict] = useState<CheckVerdict>("untested");
  const [audioVerdict, setAudioVerdict] = useState<CheckVerdict>("untested");
  const [cameraVerdict, setCameraVerdict] = useState<CheckVerdict>("untested");
  const [touchpadVerdict, setTouchpadVerdict] = useState<CheckVerdict>("untested");
  const [notes, setNotes] = useState("");

  // Screen test fullscreen state
  const [screenActive, setScreenActive] = useState(false);
  const [screenIndex, setScreenIndex] = useState(0);
  const [showOverlayHint, setShowOverlayHint] = useState(true);
  const screenBoxRef = useRef<HTMLDivElement | null>(null);

  // Keyboard test state
  const [testedKeys, setTestedKeys] = useState<Record<string, number>>({});
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [lastKeyInfo, setLastKeyInfo] = useState("");
  const [chatterWarning, setChatterWarning] = useState("");
  const lastKeyPressTimeRef = useRef<{ code: string; ts: number } | null>(null);

  // Audio & Mic state
  const [volume, setVolume] = useState(0.45);
  const [playingAudio, setPlayingAudio] = useState<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micRafRef = useRef<number | null>(null);

  // Webcam & Touchpad state
  const [camActive, setCamActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const [touchClicks, setTouchClicks] = useState({ left: 0, right: 0, middle: 0, wheel: 0, x: 0, y: 0 });

  const loadData = async () => {
    setLoading(true);
    setError("");
    try {
      const [bat, hardware] = await Promise.all([
        fetchBatteryHealth(),
        fetchHardwareInfo(),
      ]);
      setBattery(bat);
      setHw(hardware);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    return () => {
      stopMic();
      stopCamera();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Keyboard listener when Keyboard tab is active
  useEffect(() => {
    if (tab !== "keyboard") return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      const now = performance.now();
      const prev = lastKeyPressTimeRef.current;
      if (prev && prev.code === e.code && !e.repeat && now - prev.ts < 35) {
        setChatterWarning(
          t(
            `تحذير: المفتاح (${e.code}) سجّل ضغطتين سريعتين جدًا (${Math.round(now - prev.ts)}ms) — قد يكون فيه تعليق/Key Chatter.`,
            `Warning: Key (${e.code}) double-triggered in ${Math.round(now - prev.ts)}ms — possible key chatter.`
          )
        );
      }
      if (!e.repeat) {
        lastKeyPressTimeRef.current = { code: e.code, ts: now };
      }
      setActiveKey(e.code);
      setLastKeyInfo(`${e.code} (key: "${e.key}")`);
      setTestedKeys((old) => ({ ...old, [e.code]: (old[e.code] || 0) + 1 }));
    };
    const onKeyUp = () => setActiveKey(null);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [tab, lang]);

  // Fullscreen Screen Test keyboard navigation
  useEffect(() => {
    if (!screenActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        exitScreenTest();
      } else if (e.key === "ArrowRight" || e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setScreenIndex((i) => (i + 1) % SCREEN_PATTERNS.length);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setScreenIndex((i) => (i - 1 + SCREEN_PATTERNS.length) % SCREEN_PATTERNS.length);
      } else if (e.key.toLowerCase() === "h") {
        setShowOverlayHint((v) => !v);
      }
    };
    const onFsChange = () => {
      if (!document.fullscreenElement) setScreenActive(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFsChange);
    };
  }, [screenActive]);

  const startScreenTest = async (startIdx = 0) => {
    setScreenIndex(startIdx);
    setShowOverlayHint(true);
    setScreenActive(true);
    setTimeout(() => {
      if (screenBoxRef.current && screenBoxRef.current.requestFullscreen) {
        void screenBoxRef.current.requestFullscreen().catch(() => {});
      }
    }, 50);
  };

  const exitScreenTest = () => {
    setScreenActive(false);
    if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {});
    }
  };

  // Web Audio Stereo & Frequency Generator (100% offline!)
  const playTone = (channel: "left" | "right" | "both", freqStart: number, freqEnd?: number, durationMs = 1400, tag = "tone") => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") void ctx.resume();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freqStart, ctx.currentTime);
      if (freqEnd) {
        osc.frequency.exponentialRampToValueAtTime(freqEnd, ctx.currentTime + durationMs / 1000);
      }

      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(volume, ctx.currentTime + 0.05);
      gain.gain.setValueAtTime(volume, ctx.currentTime + durationMs / 1000 - 0.1);
      gain.gain.linearRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);

      if (typeof ctx.createStereoPanner === "function") {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(channel === "left" ? -1 : channel === "right" ? 1 : 0, ctx.currentTime);
        osc.connect(gain);
        gain.connect(panner);
        panner.connect(ctx.destination);
      } else {
        osc.connect(gain);
        gain.connect(ctx.destination);
      }

      setPlayingAudio(tag);
      osc.start();
      osc.stop(ctx.currentTime + durationMs / 1000);
      osc.onended = () => setPlayingAudio((cur) => (cur === tag ? null : cur));
    } catch (e) {
      setError(String(e));
    }
  };

  const startMic = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      setMicActive(true);

      const tick = () => {
        if (!micStreamRef.current) return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
        micRafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) {
      setError(t("تعذر فتح المايكروفون (تأكد من وجود مايك وإعطاء الصلاحية): ", "Could not open microphone: ") + String(e));
    }
  };

  const stopMic = () => {
    if (micRafRef.current) cancelAnimationFrame(micRafRef.current);
    micRafRef.current = null;
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((tr) => tr.stop());
      micStreamRef.current = null;
    }
    setMicActive(false);
    setMicLevel(0);
  };

  const startCamera = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      camStreamRef.current = stream;
      setCamActive(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 60);
    } catch (e) {
      setError(t("تعذر فتح الكاميرا: ", "Could not open webcam: ") + String(e));
    }
  };

  const stopCamera = () => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((tr) => tr.stop());
      camStreamRef.current = null;
    }
    setCamActive(false);
  };

  const handleSaveInspection = async () => {
    setError("");
    setSavedBanner("");
    try {
      const diskSummary =
        hw && hw.disks.length > 0
          ? hw.disks.map((d) => `${d.model} (${d.healthStatus}, ${d.powerOnHours ?? "?"}h)`).join(" | ")
          : "Not checked";
      await saveLaptopInspection({
        batteryHealthPercent: battery?.healthPercent ?? null,
        batteryCycles: battery?.cycleCount ?? null,
        screenStatus: screenVerdict,
        keyboardStatus: keyboardVerdict,
        keyboardTestedCount: Object.keys(testedKeys).length,
        audioStatus: audioVerdict,
        cameraStatus: cameraVerdict,
        touchpadStatus: touchpadVerdict,
        diskSummary,
        notes,
      });
      setSavedBanner(t("تم حفظ نتيجة فحص اللاب المستعمل في التقرير الشامل!", "Used laptop inspection saved to the comprehensive report!"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const verdictBadge = (v: CheckVerdict) => {
    if (v === "pass")
      return <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">{t("سليم ✓", "Pass ✓")}</span>;
    if (v === "fail")
      return <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">{t("به عيب ✕", "Defect ✕")}</span>;
    return <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-400">{t("لم يُفحص", "Untested")}</span>;
  };

  const batteryVerdictBadge = (b: BatteryHealthInfo | null) => {
    if (!b || !b.present) return <span className="text-slate-400">{t("لا توجد بطارية", "No Battery")}</span>;
    if (b.verdict === "excellent") return <span className="font-bold text-emerald-400">{t("ممتازة (≥85%)", "Excellent (≥85%)")}</span>;
    if (b.verdict === "good") return <span className="font-bold text-cyan-400">{t("جيدة (70–84%)", "Good (70–84%)")}</span>;
    if (b.verdict === "fair") return <span className="font-bold text-amber-400">{t("متوسطة — مستهلكة (50–69%)", "Fair / Worn (50–69%)")}</span>;
    if (b.verdict === "poor") return <span className="font-bold text-rose-400">{t("ضعيفة تحتاج تغيير (<50%)", "Poor — Replace (<50%)")}</span>;
    return <span className="text-slate-300">{b.status}</span>;
  };

  const currentPattern = SCREEN_PATTERNS[screenIndex];

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      {/* Fullscreen Dead Pixel & Color Test Overlay */}
      {screenActive && (
        <div
          ref={screenBoxRef}
          onClick={() => setScreenIndex((i) => (i + 1) % SCREEN_PATTERNS.length)}
          style={{ background: currentPattern.bg }}
          className="fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-between p-6 select-none"
        >
          {showOverlayHint && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/85 px-4 py-2.5 text-xs text-slate-100 shadow-2xl backdrop-blur"
            >
              <span className="font-bold text-cyan-300">
                {screenIndex + 1}/{SCREEN_PATTERNS.length}: {t(currentPattern.nameAr, currentPattern.nameEn)}
              </span>
              <span className="text-slate-400">|</span>
              <span className="text-[11px] text-slate-300">
                {t("اضغط في أي مكان أو بالأسهم لتغيير اللون · H لإخفاء الشريط · ESC للخروج", "Click or Arrow keys for next color · H to hide bar · ESC to exit")}
              </span>
              <button
                onClick={exitScreenTest}
                className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-bold text-white hover:bg-rose-500"
              >
                {t("خروج", "Exit")}
              </button>
            </div>
          )}
          <div />
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-100">
            <Laptop className="h-5 w-5 text-cyan-400" />
            {t("فحص اللاب توب المستعمل قبل الشراء", "Used Laptop Pre-Purchase Inspector")}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {t(
              "فحص شامل في مكان واحد: صحة البطارية ودورات الشحن، حالة الهارد وساعات تشغيله، الشاشة بكل الألوان، الكيبورد، الصوت والمايك، والكاميرا والتاتش باد.",
              "All-in-one used laptop checklist: Battery health & cycles, Disk S.M.A.R.T & hours, Full-screen color test, Keyboard, Stereo Audio/Mic, Webcam & Touchpad."
            )}
          </p>
        </div>
        <button
          onClick={() => void loadData()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-cyan-400" : ""}`} />
          {t("تحديث بيانات اللاب", "Refresh Laptop Data")}
        </button>
      </div>

      {/* Checklist Status Bar */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <button onClick={() => setTab("summary")} className={`rounded-xl border p-3 text-start transition ${tab === "summary" ? "border-cyan-500/50 bg-slate-900" : "border-slate-800 bg-slate-900/60"}`}>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>{t("البطارية", "Battery")}</span>
            <Battery className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <div className="mt-1 font-mono text-sm font-bold text-slate-100">
            {battery?.healthPercent != null ? `${battery.healthPercent}%` : battery?.present ? `${battery.chargePercent ?? "?"}%` : "N/A"}
          </div>
        </button>

        <button onClick={() => setTab("summary")} className={`rounded-xl border p-3 text-start transition ${tab === "summary" ? "border-cyan-500/50 bg-slate-900" : "border-slate-800 bg-slate-900/60"}`}>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>{t("الهارد", "Disk")}</span>
            <HardDrive className="h-3.5 w-3.5 text-cyan-400" />
          </div>
          <div className="mt-1 text-xs font-bold text-slate-100">
            {hw?.disks.length ? hw.disks[0].healthStatus : t("—", "—")}
          </div>
        </button>

        <button onClick={() => setTab("screen")} className={`rounded-xl border p-3 text-start transition ${tab === "screen" ? "border-cyan-500/50 bg-slate-900" : "border-slate-800 bg-slate-900/60"}`}>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>{t("الشاشة", "Screen")}</span>
            <Monitor className="h-3.5 w-3.5 text-blue-400" />
          </div>
          <div className="mt-1">{verdictBadge(screenVerdict)}</div>
        </button>

        <button onClick={() => setTab("keyboard")} className={`rounded-xl border p-3 text-start transition ${tab === "keyboard" ? "border-cyan-500/50 bg-slate-900" : "border-slate-800 bg-slate-900/60"}`}>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>{t("الكيبورد", "Keyboard")}</span>
            <Keyboard className="h-3.5 w-3.5 text-indigo-400" />
          </div>
          <div className="mt-1">{verdictBadge(keyboardVerdict)}</div>
        </button>

        <button onClick={() => setTab("audio")} className={`rounded-xl border p-3 text-start transition ${tab === "audio" ? "border-cyan-500/50 bg-slate-900" : "border-slate-800 bg-slate-900/60"}`}>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>{t("الصوت والمايك", "Audio & Mic")}</span>
            <Volume2 className="h-3.5 w-3.5 text-amber-400" />
          </div>
          <div className="mt-1">{verdictBadge(audioVerdict)}</div>
        </button>

        <button onClick={() => setTab("extras")} className={`rounded-xl border p-3 text-start transition ${tab === "extras" ? "border-cyan-500/50 bg-slate-900" : "border-slate-800 bg-slate-900/60"}`}>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>{t("الكاميرا والتاتش", "Cam & Touch")}</span>
            <Camera className="h-3.5 w-3.5 text-purple-400" />
          </div>
          <div className="mt-1">{verdictBadge(cameraVerdict === "fail" || touchpadVerdict === "fail" ? "fail" : cameraVerdict === "pass" && touchpadVerdict === "pass" ? "pass" : "untested")}</div>
        </button>
      </div>

      {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}
      {savedBanner && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" /> {savedBanner}
        </div>
      )}

      {/* TAB 1: Battery + Disk Health + Final Save Card */}
      {tab === "summary" && (
        <div className="space-y-5">
          {/* Battery Health Card */}
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {battery?.isCharging ? <BatteryCharging className="h-5 w-5 text-emerald-400" /> : <Battery className="h-5 w-5 text-emerald-400" />}
                <h3 className="text-sm font-bold text-slate-100">{t("حالة البطارية والتآكل (Battery Health)", "Battery Health & Wear Analysis")}</h3>
              </div>
              <button
                onClick={() => void downloadWindowsBatteryReport().catch((e) => setError(String(e)))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5 text-cyan-400" />
                {t("تقرير بطارية ويندوز الرسمي (batteryreport)", "Download Official batteryreport.html")}
              </button>
            </div>

            {battery && battery.present ? (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
                  <div className="rounded-xl bg-slate-950 p-3">
                    <div className="text-[10px] text-slate-500">{t("صحة البطارية", "Battery Health")}</div>
                    <div className="mt-1 font-mono text-lg font-black text-emerald-400">
                      {battery.healthPercent != null ? `${battery.healthPercent}%` : "—"}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-950 p-3">
                    <div className="text-[10px] text-slate-500">{t("نسبة التآكل (Wear)", "Wear Level")}</div>
                    <div className={`mt-1 font-mono text-lg font-black ${(battery.wearPercent || 0) > 35 ? "text-rose-400" : "text-amber-300"}`}>
                      {battery.wearPercent != null ? `${battery.wearPercent}%` : "—"}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-950 p-3">
                    <div className="text-[10px] text-slate-500">{t("دورات الشحن (Cycles)", "Cycle Count")}</div>
                    <div className="mt-1 font-mono text-lg font-black text-cyan-300">
                      {battery.cycleCount != null ? battery.cycleCount : "—"}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-950 p-3">
                    <div className="text-[10px] text-slate-500">{t("الشحن الحالي", "Current Charge")}</div>
                    <div className="mt-1 font-mono text-base font-bold text-slate-100">
                      {battery.chargePercent != null ? `${battery.chargePercent}%` : "—"} ({battery.status})
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-950 p-3">
                    <div className="text-[10px] text-slate-500">{t("السعة المصممة", "Design Capacity")}</div>
                    <div className="mt-1 font-mono text-sm font-bold text-slate-200">
                      {battery.designCapacityMWh ? `${battery.designCapacityMWh.toLocaleString()} mWh` : "—"}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-950 p-3">
                    <div className="text-[10px] text-slate-500">{t("السعة الفعلية الآن", "Full Charge Now")}</div>
                    <div className="mt-1 font-mono text-sm font-bold text-slate-200">
                      {battery.fullChargeCapacityMWh ? `${battery.fullChargeCapacityMWh.toLocaleString()} mWh` : "—"}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-xs">
                  <span>{t("التقييم:", "Verdict:")} {batteryVerdictBadge(battery)}</span>
                  <span className="text-slate-400">
                    {battery.name} · {battery.chemistry} {battery.voltageMv ? `· ${(battery.voltageMv / 1000).toFixed(2)}V` : ""}
                  </span>
                </div>
              </>
            ) : (
              <div className="rounded-xl bg-slate-950 p-4 text-xs text-slate-400">
                {t(
                  "لم يتم رصد بطارية (قد يكون جهاز كمبيوتر مكتبي Desktop أو بطارية اللاب مفصولة/تالفة تمامًا).",
                  "No battery detected (Desktop PC, or laptop battery is missing/completely dead)."
                )}
              </div>
            )}
          </div>

          {/* Embedded Disk Health S.M.A.R.T */}
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <HardDrive className="h-4 w-4 text-cyan-400" />
              {t("حالة الهارد وساعات التشغيل (مؤشر عمر اللاب المستعمل)", "Disk S.M.A.R.T Health & Power-On Hours")}
            </h3>
            {!hw?.disks.length ? (
              <p className="text-xs text-slate-500">{t("تظهر تفاصيل الهارد عند التشغيل على نظام Windows.", "Physical disk S.M.A.R.T details appear when running on Windows.")}</p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {hw.disks.map((d) => (
                  <div key={d.index} className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-100">{d.model}</span>
                      <span className={`font-bold ${d.healthStatus === "Healthy" ? "text-emerald-400" : d.healthStatus === "Warning" ? "text-amber-400" : "text-rose-400"}`}>
                        {d.healthStatus}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                      <div><span className="text-slate-500">{t("النوع:", "Type:")}</span> <strong className="text-slate-200">{d.mediaType}</strong></div>
                      <div><span className="text-slate-500">{t("السعة:", "Size:")}</span> <strong className="text-slate-200">{d.sizeGB} GB</strong></div>
                      <div><span className="text-slate-500">{t("التآكل:", "Wear:")}</span> <strong className="text-amber-300">{d.wearPercent != null ? `${d.wearPercent}%` : "—"}</strong></div>
                      <div><span className="text-slate-500">{t("ساعات العمل:", "Hours:")}</span> <strong className="text-cyan-300">{d.powerOnHours != null ? `${d.powerOnHours}h` : "—"}</strong></div>
                    </div>
                    {(d.reallocatedSectors || 0) > 0 && (
                      <div className="flex items-center gap-1.5 text-rose-400 font-semibold">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {t(`تحذير: يوجد ${d.reallocatedSectors} قطاع تالف (Bad/Reallocated Sectors)!`, `Warning: ${d.reallocatedSectors} reallocated/bad sectors detected!`)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Save & Export Inspection Summary */}
          <div className="space-y-3 rounded-2xl border border-cyan-500/25 bg-slate-900 p-5">
            <h3 className="text-sm font-bold text-slate-100">{t("ملاحظات وحفظ تقرير فحص اللاب", "Notes & Save Laptop Inspection Report")}</h3>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t("اكتب ملاحظاتك (مثال: خدش بسيط في الغطاء، الشاحن أصلي، الكيبورد سليم...)", "Add inspection notes (e.g. chassis condition, charger original, dead pixels)...")}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-slate-200"
            />
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => void handleSaveInspection()}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400"
              >
                <Save className="h-4 w-4" />
                {t("حفظ نتيجة الفحص في التقرير", "Save Inspection Result")}
              </button>
              <button
                onClick={() => void downloadReport("html", lang)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-4 w-4 text-cyan-400" />
                {t("تصدير التقرير الكامل HTML", "Export Full HTML Report")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Screen Color & Dead Pixel Test */}
      {tab === "screen" && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-100">
                <Monitor className="h-5 w-5 text-blue-400" />
                {t("اختبار الشاشة بجميع الألوان (Dead Pixels & Backlight Bleed)", "Full-Screen Color & Dead Pixel Test")}
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                {t(
                  "افتح وضع ملء الشاشة وتنقل بين الألوان الـ 10 (أحمر، أخضر، أزرق، أبيض، أسود، رمادي، أصفر، سماوي، بنفسجي، تدرج ألوان) لاكتشاف أي بكسلات ميتة أو بقع أو تسريب إضاءة.",
                  "Launch fullscreen and cycle through all 10 solid colors & gradients to spot dead/stuck pixels, yellowing, or backlight bleed."
                )}
              </p>
            </div>
            <button
              onClick={() => void startScreenTest(0)}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-500"
            >
              <Maximize2 className="h-4 w-4" />
              {t("بدء اختبار الشاشة (ملء الشاشة)", "Start Fullscreen Screen Test")}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {SCREEN_PATTERNS.map((p, idx) => (
              <button
                key={p.id}
                onClick={() => void startScreenTest(idx)}
                className="group overflow-hidden rounded-xl border border-slate-700 text-start transition hover:scale-[1.02] hover:border-cyan-400"
              >
                <div className="h-16 w-full" style={{ background: p.bg }} />
                <div className="bg-slate-950 p-2 text-[11px] font-semibold text-slate-200">
                  {t(p.nameAr, p.nameEn)}
                </div>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4 text-xs">
            <span className="font-semibold text-slate-300">{t("سجّل نتيجة فحص الشاشة:", "Mark Screen Test Result:")}</span>
            <div className="flex gap-2">
              <button
                onClick={() => setScreenVerdict("pass")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-bold ${screenVerdict === "pass" ? "bg-emerald-500 text-slate-950" : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"}`}
              >
                <CheckCircle2 className="h-4 w-4" /> {t("الشاشة سليمة", "Screen Pass")}
              </button>
              <button
                onClick={() => setScreenVerdict("fail")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-bold ${screenVerdict === "fail" ? "bg-rose-600 text-white" : "border border-rose-500/30 bg-rose-500/10 text-rose-300"}`}
              >
                <XCircle className="h-4 w-4" /> {t("يوجد عيب بالشاشة", "Screen Defect")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Interactive Keyboard Tester */}
      {tab === "keyboard" && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-100">
                <Keyboard className="h-5 w-5 text-indigo-400" />
                {t("اختبار الكيبورد التفاعلي الكامل", "Full Interactive Keyboard Tester")}
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                {t(
                  "اضغط على كل مفتاح في الكيبورد — سيتحوّل للأخضر بمجرد استجابته (يعمل سواء لغة الكيبورد عربي أو إنجليزي، ويكشف المفاتيح المعلّقة).",
                  "Press every key on the laptop — each responsive key lights up green (works in Arabic or English layout and detects key chatter)."
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-xl bg-slate-950 px-3 py-1.5 font-mono text-xs text-emerald-300">
                {t(`تم اختبار: ${Object.keys(testedKeys).length} مفتاح`, `Tested: ${Object.keys(testedKeys).length} keys`)}
              </span>
              <button
                onClick={() => {
                  setTestedKeys({});
                  setLastKeyInfo("");
                  setChatterWarning("");
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <RotateCcw className="h-3.5 w-3.5" /> {t("تصفير", "Reset")}
              </button>
            </div>
          </div>

          {lastKeyInfo && (
            <div className="rounded-xl bg-slate-950 px-3.5 py-2 font-mono text-xs text-cyan-300" dir="ltr">
              Last Key: {lastKeyInfo}
            </div>
          )}
          {chatterWarning && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              {chatterWarning}
            </div>
          )}

          {/* Physical Keyboard Map (always LTR to match physical key layout!) */}
          <div dir="ltr" className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <div className="min-w-[720px] space-y-1.5">
              {KEYBOARD_ROWS.map((row, rIdx) => (
                <div key={rIdx} className="flex gap-1.5">
                  {row.map((k) => {
                    const isPressed = activeKey === k.code;
                    const count = testedKeys[k.code] || 0;
                    return (
                      <div
                        key={k.code}
                        className={`flex h-10 flex-1 items-center justify-center rounded-lg border px-1.5 font-mono text-[11px] font-bold transition ${k.w || "min-w-[38px]"} ${
                          isPressed
                            ? "scale-95 border-cyan-300 bg-cyan-400 text-slate-950"
                            : count > 0
                              ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
                              : "border-slate-700 bg-slate-900 text-slate-300"
                        }`}
                      >
                        {k.label}
                      </div>
                    );
                  })}
                </div>
              ))}
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-800 pt-3">
                {NAV_AND_NUMPAD_KEYS.map((k) => {
                  const isPressed = activeKey === k.code;
                  const count = testedKeys[k.code] || 0;
                  return (
                    <div
                      key={k.code}
                      className={`flex h-8 min-w-[46px] items-center justify-center rounded-lg border px-2 font-mono text-[10px] font-bold ${
                        isPressed
                          ? "border-cyan-300 bg-cyan-400 text-slate-950"
                          : count > 0
                            ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
                            : "border-slate-800 bg-slate-900 text-slate-400"
                      }`}
                    >
                      {k.label}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4 text-xs">
            <span className="font-semibold text-slate-300">{t("سجّل نتيجة اختبار الكيبورد:", "Mark Keyboard Test Result:")}</span>
            <div className="flex gap-2">
              <button
                onClick={() => setKeyboardVerdict("pass")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-bold ${keyboardVerdict === "pass" ? "bg-emerald-500 text-slate-950" : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"}`}
              >
                <CheckCircle2 className="h-4 w-4" /> {t("الكيبورد سليم", "Keyboard Pass")}
              </button>
              <button
                onClick={() => setKeyboardVerdict("fail")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-bold ${keyboardVerdict === "fail" ? "bg-rose-600 text-white" : "border border-rose-500/30 bg-rose-500/10 text-rose-300"}`}
              >
                <XCircle className="h-4 w-4" /> {t("يوجد مفاتيح لا تعمل", "Keyboard Defect")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Stereo Speakers & Microphone Test */}
      {tab === "audio" && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-100">
                <Volume2 className="h-5 w-5 text-amber-400" />
                {t("اختبار السماعات (يمين / يسار / ترددات) والمايكروفون", "Stereo Speakers, Frequencies & Microphone Test")}
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                {t(
                  "اختبر كل سماعة على حدة للتأكد من عدم وجود خشخشة أو سماعة فاصلة، ثم اختبر حساسية المايك الداخلي.",
                  "Test left and right speakers individually plus bass/treble/sweep frequencies for distortion, then check mic input."
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400">{t("الصوت:", "Vol:")} {Math.round(volume * 100)}%</span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-28 accent-amber-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <button
              onClick={() => playTone("left", 440, undefined, 1500, "left")}
              className={`flex items-center justify-center gap-2 rounded-xl border p-4 text-xs font-bold transition ${playingAudio === "left" ? "border-cyan-400 bg-cyan-500/20 text-cyan-200" : "border-slate-700 bg-slate-950 text-slate-100 hover:border-cyan-500/50"}`}
            >
              <Play className="h-4 w-4 text-cyan-400" />
              {t("السماعة اليسرى فقط (Left)", "Left Speaker Only")}
            </button>
            <button
              onClick={() => playTone("both", 523.25, undefined, 1500, "both")}
              className={`flex items-center justify-center gap-2 rounded-xl border p-4 text-xs font-bold transition ${playingAudio === "both" ? "border-emerald-400 bg-emerald-500/20 text-emerald-200" : "border-slate-700 bg-slate-950 text-slate-100 hover:border-emerald-500/50"}`}
            >
              <Volume2 className="h-4 w-4 text-emerald-400" />
              {t("السماعتين معًا (Stereo L+R)", "Both Speakers (Stereo)")}
            </button>
            <button
              onClick={() => playTone("right", 440, undefined, 1500, "right")}
              className={`flex items-center justify-center gap-2 rounded-xl border p-4 text-xs font-bold transition ${playingAudio === "right" ? "border-amber-400 bg-amber-500/20 text-amber-200" : "border-slate-700 bg-slate-950 text-slate-100 hover:border-amber-500/50"}`}
            >
              <Play className="h-4 w-4 text-amber-400" />
              {t("السماعة اليمنى فقط (Right)", "Right Speaker Only")}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <button onClick={() => playTone("both", 150, undefined, 1600, "bass")} className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:border-slate-600">
              {t("تردد منخفض (Bass 150Hz)", "Low Bass (150Hz)")}
            </button>
            <button onClick={() => playTone("both", 440, undefined, 1400, "mid")} className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:border-slate-600">
              {t("تردد متوسط (440Hz)", "Mid Tone (440Hz)")}
            </button>
            <button onClick={() => playTone("both", 2000, undefined, 1400, "high")} className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:border-slate-600">
              {t("تردد عالي (Treble 2kHz)", "High Treble (2kHz)")}
            </button>
            <button onClick={() => playTone("both", 140, 3800, 2800, "sweep")} className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-500/20">
              {t("مسح الترددات (كشف الخشخشة)", "Frequency Sweep (Rattle)")}
            </button>
          </div>

          {/* Microphone Live Meter */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-bold text-slate-200">
                <Mic className="h-4 w-4 text-cyan-400" />
                {t("اختبار المايكروفون الداخلي", "Internal Microphone Level Test")}
              </span>
              {micActive ? (
                <button onClick={stopMic} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white">
                  <Square className="h-3 w-3" /> {t("إيقاف المايك", "Stop Mic")}
                </button>
              ) : (
                <button onClick={() => void startMic()} className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950">
                  <Mic className="h-3.5 w-3.5" /> {t("بدء اختبار المايك", "Test Microphone")}
                </button>
              )}
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-amber-400 transition-all duration-75"
                style={{ width: `${micLevel}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-400">
              {micActive ? t(`تكلّم الآن — مستوى الإشارة: ${micLevel}%`, `Speak now — signal level: ${micLevel}%`) : t("اضغط بدء اختبار المايك للتأكد من استجابته لصوتك.", "Click Test Microphone and speak to verify live input.")}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4 text-xs">
            <span className="font-semibold text-slate-300">{t("سجّل نتيجة اختبار الصوت والمايك:", "Mark Audio & Mic Result:")}</span>
            <div className="flex gap-2">
              <button
                onClick={() => setAudioVerdict("pass")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-bold ${audioVerdict === "pass" ? "bg-emerald-500 text-slate-950" : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"}`}
              >
                <CheckCircle2 className="h-4 w-4" /> {t("الصوت والمايك سليمان", "Audio Pass")}
              </button>
              <button
                onClick={() => setAudioVerdict("fail")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-bold ${audioVerdict === "fail" ? "bg-rose-600 text-white" : "border border-rose-500/30 bg-rose-500/10 text-rose-300"}`}
              >
                <XCircle className="h-4 w-4" /> {t("يوجد عيب في الصوت/المايك", "Audio Defect")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Webcam & Touchpad Extras */}
      {tab === "extras" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Webcam */}
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Camera className="h-4 w-4 text-purple-400" />
                {t("اختبار الكاميرا (Webcam)", "Webcam Test")}
              </h3>
              {camActive ? (
                <button onClick={stopCamera} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white">
                  {t("إغلاق الكاميرا", "Stop Camera")}
                </button>
              ) : (
                <button onClick={() => void startCamera()} className="rounded-lg bg-purple-500 px-3 py-1.5 text-xs font-bold text-white">
                  {t("فتح الكاميرا", "Start Camera")}
                </button>
              )}
            </div>
            <div className="flex h-56 items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
              {camActive ? (
                <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
              ) : (
                <span className="text-xs text-slate-500">{t("اضغط فتح الكاميرا للمعاينة المباشرة", "Click Start Camera to preview")}</span>
              )}
            </div>
            <div className="flex gap-2 text-xs">
              <button onClick={() => setCameraVerdict("pass")} className={`flex-1 rounded-xl py-2 font-bold ${cameraVerdict === "pass" ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-emerald-300"}`}>
                {t("الكاميرا سليمة ✓", "Camera Pass")}
              </button>
              <button onClick={() => setCameraVerdict("fail")} className={`flex-1 rounded-xl py-2 font-bold ${cameraVerdict === "fail" ? "bg-rose-600 text-white" : "bg-slate-800 text-rose-300"}`}>
                {t("بها عيب ✕", "Defect")}
              </button>
            </div>
          </div>

          {/* Touchpad & Mouse */}
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <MousePointer2 className="h-4 w-4 text-cyan-400" />
              {t("اختبار التاتش باد والأزرار والسكرول", "Touchpad, Buttons & Scroll Test")}
            </h3>
            <div
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setTouchClicks((c) => ({ ...c, x: Math.round(e.clientX - rect.left), y: Math.round(e.clientY - rect.top) }));
              }}
              onClick={() => setTouchClicks((c) => ({ ...c, left: c.left + 1 }))}
              onContextMenu={(e) => {
                e.preventDefault();
                setTouchClicks((c) => ({ ...c, right: c.right + 1 }));
              }}
              onAuxClick={(e) => {
                if (e.button === 1) setTouchClicks((c) => ({ ...c, middle: c.middle + 1 }));
              }}
              onWheel={() => setTouchClicks((c) => ({ ...c, wheel: c.wheel + 1 }))}
              className="flex h-56 cursor-crosshair flex-col items-center justify-center rounded-xl border border-dashed border-cyan-500/40 bg-slate-950 p-4 text-center select-none"
            >
              <p className="text-xs font-semibold text-slate-300">
                {t("حرّك التاتش باد هنا، واضغط كليك شمال ويمين وجرّب السكرول بإصبعين", "Move pointer here, test Left/Right click and two-finger scroll")}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2 font-mono text-xs sm:grid-cols-4">
                <div className="rounded-lg bg-slate-900 px-3 py-2 text-emerald-300">L: {touchClicks.left}</div>
                <div className="rounded-lg bg-slate-900 px-3 py-2 text-amber-300">R: {touchClicks.right}</div>
                <div className="rounded-lg bg-slate-900 px-3 py-2 text-cyan-300">Scroll: {touchClicks.wheel}</div>
                <div className="rounded-lg bg-slate-900 px-3 py-2 text-slate-300">{touchClicks.x},{touchClicks.y}</div>
              </div>
            </div>
            <div className="flex gap-2 text-xs">
              <button onClick={() => setTouchpadVerdict("pass")} className={`flex-1 rounded-xl py-2 font-bold ${touchpadVerdict === "pass" ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-emerald-300"}`}>
                {t("التاتش باد سليم ✓", "Touchpad Pass")}
              </button>
              <button onClick={() => setTouchpadVerdict("fail")} className={`flex-1 rounded-xl py-2 font-bold ${touchpadVerdict === "fail" ? "bg-rose-600 text-white" : "bg-slate-800 text-rose-300"}`}>
                {t("به عيب ✕", "Defect")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
