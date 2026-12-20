import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Cpu,
  FileWarning,
  FolderOpen,
  HardDrive,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
  Terminal,
  Wrench,
  XCircle,
  Zap,
} from "lucide-react";
import { WHITELISTED_COMMANDS } from "../data/mockData";
import { useI18n } from "../i18n";
import {
  cancelWhitelistedCommand,
  createLogEntry,
  createRestorePoint,
  downloadReport,
  executeWhitelistedCommand,
  fetchDefenderStatus,
  fetchIntegrityLogDetails,
  fetchServices,
  fetchSystemInfo,
  recordIntegritySummary,
  restartWindows,
  runDefenderQuickScan,
  serviceAction,
  subscribeOperationStream,
} from "../services/api";
import {
  DefenderStatus,
  FileIntegrityItem,
  SystemInfo,
  WindowsIntegrityLogDetails,
  WindowsServiceItem,
} from "../types";
import { ConfirmationModal } from "./ConfirmationModal";

type SubTab = "integrity" | "auto" | "disk" | "services";

interface RepairSummary {
  mode: "scan" | "repair" | "auto";
  outcome: "clean" | "repaired" | "issues-found" | "unresolved" | "needs-source" | "partial" | "cancelled" | "failed";
  summaryAr: string;
  summaryEn: string;
  dismStatus: string;
  sfcStatus: string;
  repairedFiles: FileIntegrityItem[];
  unrepairedFiles: FileIntegrityItem[];
  detectedFiles: FileIntegrityItem[];
}

interface OsRepairHubViewProps {
  systemInfo: SystemInfo | null;
}

export const OsRepairHubView: React.FC<OsRepairHubViewProps> = ({ systemInfo }) => {
  const { lang, t } = useI18n();
  const [subTab, setSubTab] = useState<SubTab>("integrity");

  // Integrity & Auto shared live state
  const [isRunning, setIsRunning] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [stageText, setStageText] = useState("");
  const [liveOutput, setLiveOutput] = useState("");
  const [summary, setSummary] = useState<RepairSummary | null>(null);
  const [logDetails, setLogDetails] = useState<WindowsIntegrityLogDetails | null>(null);
  const [customSourceEnabled, setCustomSourceEnabled] = useState(false);
  const [customSourcePath, setCustomSourcePath] = useState("");
  const [autoIncludeRestorePoint, setAutoIncludeRestorePoint] = useState(true);
  const [autoSteps, setAutoSteps] = useState<
    Array<{ id: string; titleAr: string; titleEn: string; status: "pending" | "running" | "done" | "warn" | "failed" | "skipped"; note?: string }>
  >([]);

  // CHKDSK state
  const [chkdskOutput, setChkdskOutput] = useState("");
  const [chkdskRunning, setChkdskRunning] = useState(false);
  const [chkdskModalOpen, setChkdskModalOpen] = useState(false);

  // Services, Defender & Console state
  const [services, setServices] = useState<WindowsServiceItem[]>([]);
  const [servicesLoading, setServicesLoading] = useState(false);
  const [servicesError, setServicesError] = useState("");
  const [defender, setDefender] = useState<DefenderStatus | null>(systemInfo?.defenderStatus || null);
  const [defenderOut, setDefenderOut] = useState("");
  const [defenderBusy, setDefenderBusy] = useState(false);
  const [selectedCmd, setSelectedCmd] = useState(WHITELISTED_COMMANDS[0].command);
  const [consoleOut, setConsoleOut] = useState("");
  const [consoleBusy, setConsoleBusy] = useState(false);

  const opIdRef = useRef<string | null>(null);
  const cancelRef = useRef(false);
  const unsubStreamRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (unsubStreamRef.current) unsubStreamRef.current();
    };
  }, []);

  const loadServicesAndDefender = async () => {
    setServicesLoading(true);
    setServicesError("");
    try {
      const [svcs, def] = await Promise.all([
        fetchServices().catch((e) => {
          setServicesError(e instanceof Error ? e.message : String(e));
          return [];
        }),
        fetchDefenderStatus().catch(() => null),
      ]);
      setServices(svcs);
      if (def) setDefender(def);
    } finally {
      setServicesLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === "services") void loadServicesAndDefender();
  }, [subTab]);

  const appendLive = (chunk: string) => {
    setLiveOutput((prev) => (prev + chunk).slice(-60000));
  };

  const runStreamedCommand = async (
    label: string,
    command: string,
    operationId: string,
    customSource?: string
  ) => {
    if (cancelRef.current) {
      return { success: false, cancelled: true, stdout: "", stderr: "Cancelled", exitCode: 1 };
    }
    appendLive(`\n\n========== ${label} ==========\n> ${command}\n`);
    if (unsubStreamRef.current) unsubStreamRef.current();
    unsubStreamRef.current = subscribeOperationStream(operationId, (evt) => {
      if ((evt.type === "stdout" || evt.type === "stderr") && evt.data) {
        appendLive(evt.data);
      }
    });
    const res = await executeWhitelistedCommand(command, { customSource, operationId });
    if (unsubStreamRef.current) {
      unsubStreamRef.current();
      unsubStreamRef.current = null;
    }
    appendLive(`\n[Exit Code: ${res.exitCode}]\n`);
    await createLogEntry({
      operation: "OS_Repair",
      command,
      exitCode: res.exitCode,
      output: res.stdout,
      errorOutput: res.stderr,
      result: res.success ? "SUCCESS" : res.cancelled ? "CANCELLED" : "ERROR",
    });
    return res;
  };

  const handleStop = async () => {
    const id = opIdRef.current;
    if (!id || !isRunning || isStopping) return;
    cancelRef.current = true;
    setIsStopping(true);
    setStageText(t("جارٍ إيقاف الأمر النشط...", "Stopping active Windows command..."));
    try {
      await cancelWhitelistedCommand(id);
    } catch {
      // ignore
    }
  };

  const runIntegrityFlow = async (mode: "scan" | "repair") => {
    if (isRunning) return;
    const startedAt = new Date().toISOString();
    const baseOpId = "osrep-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
    opIdRef.current = baseOpId;
    cancelRef.current = false;

    setIsRunning(true);
    setIsStopping(false);
    setLiveOutput("");
    setSummary(null);
    setLogDetails(null);
    setStageText(t("التحقق من إصدار الويندوز وصلاحيات المسؤول...", "Checking Windows version and administrator rights..."));

    let dismStatus = t("لم يُشغّل", "Not run");
    let sfcStatus = t("لم يُشغّل", "Not run");
    let dismFailedMissingSource = false;
    let dismExit = 0;
    let sfcExit = 0;
    let sfcOut = "";

    try {
      const info = await fetchSystemInfo();
      if (!info.isWindows) throw new Error(t("هذه العملية تتطلب تشغيل التطبيق على نظام Windows.", "This operation requires Windows."));
      if (!info.isAdmin) throw new Error(t("مطلوب صلاحيات المسؤول (Administrator). أعد تشغيل البرنامج كمسؤول.", "Administrator privileges are required. Restart the app as Administrator."));

      const isWin7 = info.windowsGeneration === "win7" || /windows 7/i.test(info.osVersion);
      appendLive(`Windows: ${info.osVersion} (Build ${info.buildNumber}) | Mode: ${mode.toUpperCase()}\n`);

      // Step 1: DISM ScanHealth (Win 8/10/11)
      if (!isWin7) {
        const op1 = baseOpId + "-d1";
        opIdRef.current = op1;
        setStageText(t("1/3 — فحص مخزن مكونات ويندوز (DISM ScanHealth)...", "1/3 — Scanning Windows component store (DISM ScanHealth)..."));
        const scanRes = await runStreamedCommand("DISM ScanHealth", "DISM /Online /Cleanup-Image /ScanHealth", op1);
        if (cancelRef.current || scanRes.cancelled) throw new Error("__CANCELLED__");
        dismExit = scanRes.exitCode;
        dismStatus = scanRes.exitCode === 0 ? t("اكتمل الفحص", "Scan completed") : t(`كود خطأ ${scanRes.exitCode}`, `Error code ${scanRes.exitCode}`);

        // Step 2: In Repair mode, ALWAYS proceed to RestoreHealth even if ScanHealth flagged corruption!
        if (mode === "repair") {
          const op2 = baseOpId + "-d2";
          opIdRef.current = op2;
          setStageText(t("2/3 — إصلاح مخزن مكونات ويندوز (DISM RestoreHealth)...", "2/3 — Repairing component store (DISM RestoreHealth)..."));
          const src = customSourceEnabled && customSourcePath.trim() ? customSourcePath.trim() : undefined;
          const restoreRes = await runStreamedCommand(
            "DISM RestoreHealth",
            "DISM /Online /Cleanup-Image /RestoreHealth",
            op2,
            src
          );
          if (cancelRef.current || restoreRes.cancelled) throw new Error("__CANCELLED__");
          dismExit = restoreRes.exitCode;
          const combined = (restoreRes.stdout + "\n" + restoreRes.stderr).toLowerCase();
          if (/0x800f081f|0x800f0906|source files could not be found/.test(combined)) {
            dismFailedMissingSource = true;
          }
          dismStatus = restoreRes.exitCode === 0 ? t("تم إصلاح المخزن", "RestoreHealth succeeded") : t(`فشل (${restoreRes.exitCode})`, `Failed (${restoreRes.exitCode})`);
        }
      } else {
        dismStatus = t("غير مدعوم على Win 7 (يُستخدم SFC + CBS)", "Win 7 mode (SFC + CBS)");
        appendLive("\n[Windows 7 Compatibility] Online DISM /Cleanup-Image is not present on Windows 7; proceeding with SFC + CBS file analysis.\n");
      }

      // Step 3: SFC VerifyOnly or ScanNow
      const op3 = baseOpId + "-sfc";
      opIdRef.current = op3;
      const sfcCmd = mode === "scan" ? "sfc /verifyonly" : "sfc /scannow";
      setStageText(
        mode === "scan"
          ? t("فحص ملفات النظام المحمية بدون تعديل (SFC VerifyOnly)...", "Verifying protected system files (read-only SFC)...")
          : t("فحص وإصلاح ملفات النظام التالفة (SFC ScanNow)...", "Scanning and repairing corrupt system files (SFC ScanNow)...")
      );
      const sfcRes = await runStreamedCommand(mode === "scan" ? "SFC VerifyOnly" : "SFC ScanNow", sfcCmd, op3);
      if (cancelRef.current || sfcRes.cancelled) throw new Error("__CANCELLED__");
      sfcExit = sfcRes.exitCode;
      sfcOut = (sfcRes.stdout + "\n" + sfcRes.stderr).toLowerCase();
      sfcStatus = sfcExit === 0 ? t("اكتمل (كود 0)", "Completed (exit 0)") : t(`تحذير/خطأ (${sfcExit})`, `Warning/Error (${sfcExit})`);

      // Step 4: Parse CBS.log & DISM.log for exact file paths!
      setStageText(t("قراءة سجلات CBS.log و DISM.log لاستخراج أسماء الملفات التالفة والمصلّحة...", "Reading CBS.log & DISM.log to identify exact affected files..."));
      let details: WindowsIntegrityLogDetails | null = null;
      try {
        details = await fetchIntegrityLogDetails(startedAt);
        setLogDetails(details);
      } catch {
        // non-fatal
      }

      const repairedFiles = details?.repairedFiles || [];
      const unrepairedFiles = details?.unrepairedFiles || [];
      const detectedFiles = details?.detectedFiles || [];

      let outcome: RepairSummary["outcome"] = "clean";
      let summaryAr = "";
      let summaryEn = "";

      if (mode === "scan") {
        if (unrepairedFiles.length > 0 || detectedFiles.length > 0 || /found corrupt|integrity violation/.test(sfcOut) || dismExit !== 0) {
          outcome = "issues-found";
          summaryAr = `تم اكتشاف مشاكل في ملفات النظام أو مخزن المكونات (${detectedFiles.length + unrepairedFiles.length} ملف مسجل في CBS.log). اضغط "فحص وإصلاح" لمحاولة إصلاحها.`;
          summaryEn = `Integrity issues were detected (${detectedFiles.length + unrepairedFiles.length} file entry(s) in CBS.log). Run "Scan & Repair" to repair them.`;
        } else {
          outcome = "clean";
          summaryAr = "لم يتم العثور على أي ملفات نظام تالفة. نظام التشغيل سليم.";
          summaryEn = "No corrupt protected system files were found. OS integrity looks clean.";
        }
      } else {
        if (dismFailedMissingSource) {
          outcome = "needs-source";
          summaryAr = "تعذر على DISM إيجاد ملفات مصدر الإصلاح (0x800f081f). تأكد من الإنترنت أو حدد ملف install.wim من نسخة الويندوز بالأسفل.";
          summaryEn = "DISM could not locate repair source files (0x800f081f). Check internet/Windows Update or specify a matching install.wim source below.";
        } else if (unrepairedFiles.length > 0 || /unable to fix some/.test(sfcOut)) {
          outcome = "unresolved";
          summaryAr = `تم إصلاح ${repairedFiles.length} ملف، لكن لا يزال هناك ${unrepairedFiles.length} ملف تعذر إصلاحه — راجع أسماء الملفات بالأسفل.`;
          summaryEn = `Repaired ${repairedFiles.length} file(s), but ${unrepairedFiles.length} file(s) could not be repaired — review exact file paths below.`;
        } else if (repairedFiles.length > 0 || /successfully repaired/.test(sfcOut)) {
          outcome = "repaired";
          summaryAr = `تم العثور على ملفات تالفة وإصلاحها بنجاح (${repairedFiles.length} ملف مسجّل). يُنصح بإعادة تشغيل الجهاز.`;
          summaryEn = `Corrupt system files were found and successfully repaired (${repairedFiles.length} recorded). A restart is recommended.`;
        } else if (sfcExit === 0 && (isWin7 || dismExit === 0)) {
          outcome = "clean";
          summaryAr = "اكتمل الفحص والإصلاح بنجاح ولا توجد ملفات نظام تالفة.";
          summaryEn = "Scan and repair completed cleanly with no corrupt files remaining.";
        } else {
          outcome = "partial";
          summaryAr = "انتهت الأوامر مع بعض التحذيرات — راجع المخرجات المباشرة وسجل CBS بالأسفل.";
          summaryEn = "Commands completed with warnings — review the live output and CBS log details below.";
        }
      }

      const finalSummary: RepairSummary = {
        mode,
        outcome,
        summaryAr,
        summaryEn,
        dismStatus,
        sfcStatus,
        repairedFiles,
        unrepairedFiles,
        detectedFiles,
      };
      setSummary(finalSummary);

      await recordIntegritySummary({
        mode,
        outcome,
        sfcStatus,
        dismStatus,
        repairedFiles,
        unrepairedFiles,
        summary: lang === "ar" ? summaryAr : summaryEn,
      });
    } catch (err) {
      const cancelled = cancelRef.current || (err instanceof Error && err.message === "__CANCELLED__");
      const msg = cancelled ? t("تم إيقاف العملية بواسطة المستخدم.", "Operation cancelled by user.") : err instanceof Error ? err.message : String(err);
      appendLive(`\n[${cancelled ? "CANCELLED" : "ERROR"}] ${msg}\n`);
      setSummary({
        mode,
        outcome: cancelled ? "cancelled" : "failed",
        summaryAr: msg,
        summaryEn: msg,
        dismStatus,
        sfcStatus,
        repairedFiles: [],
        unrepairedFiles: [],
        detectedFiles: [],
      });
    } finally {
      opIdRef.current = null;
      setIsRunning(false);
      setIsStopping(false);
      setStageText("");
    }
  };

  const runSmartAutoRepair = async () => {
    if (isRunning) return;
    const startedAt = new Date().toISOString();
    const baseOpId = "auto-" + Date.now().toString(36);
    cancelRef.current = false;
    setIsRunning(true);
    setIsStopping(false);
    setLiveOutput("");
    setSummary(null);
    setLogDetails(null);

    const stepsInit = [
      { id: "rp", titleAr: "إنشاء نقطة استعادة للنظام", titleEn: "Create System Restore Point", status: "pending" as const },
      { id: "dism_scan", titleAr: "فحص مخزن مكونات ويندوز (DISM)", titleEn: "DISM Component Store Scan", status: "pending" as const },
      { id: "dism_fix", titleAr: "إصلاح صورة النظام (DISM RestoreHealth)", titleEn: "DISM Image RestoreHealth", status: "pending" as const },
      { id: "sfc", titleAr: "فحص وإصلاح ملفات النظام (SFC)", titleEn: "SFC System File Repair", status: "pending" as const },
      { id: "chkdsk", titleAr: "فحص سلامة نظام الملفات (CHKDSK)", titleEn: "Online Disk Check (CHKDSK)", status: "pending" as const },
      { id: "dns", titleAr: "تنظيف كاش الشبكة (DNS Flush)", titleEn: "Flush DNS Resolver Cache", status: "pending" as const },
      { id: "report", titleAr: "تجميع تقرير الملفات النهائي", titleEn: "Build Final File-Level Report", status: "pending" as const },
    ];
    setAutoSteps(stepsInit);

    const patchStep = (id: string, status: "running" | "done" | "warn" | "failed" | "skipped", note?: string) => {
      setAutoSteps((prev) => prev.map((s) => (s.id === id ? { ...s, status, note } : s)));
    };

    try {
      const info = await fetchSystemInfo();
      if (!info.isWindows) throw new Error(t("يتطلب نظام Windows.", "Requires Windows."));
      if (!info.isAdmin) throw new Error(t("يتطلب تشغيل البرنامج كمسؤول.", "Requires Administrator privileges."));
      const isWin7 = info.windowsGeneration === "win7" || /windows 7/i.test(info.osVersion);

      // Step 1: Optional non-blocking restore point (warns instead of killing the entire repair!)
      if (autoIncludeRestorePoint) {
        patchStep("rp", "running");
        setStageText(t("إنشاء نقطة استعادة قبل الإصلاح...", "Creating pre-repair restore point..."));
        try {
          await createRestorePoint("TrustKey_AutoRepair");
          patchStep("rp", "done", t("تم الإنشاء", "Created"));
        } catch (e) {
          patchStep(
            "rp",
            "warn",
            t(
              "تعذر إنشاء نقطة استعادة (قد تكون الحماية مغلقة أو تم إنشاء نقطة خلال 24 ساعة) — سنستكمل الإصلاح.",
              "Could not create restore point (protection off or 24h cooldown) — continuing repair."
            )
          );
          appendLive(`\n[Restore Point Warning] ${String(e)}\n`);
        }
      } else {
        patchStep("rp", "skipped", t("تخطّي بناءً على اختيارك", "Skipped by user"));
      }

      if (cancelRef.current) throw new Error("__CANCELLED__");

      // Step 2 & 3: DISM (Win 8/10/11)
      let dismStatus = "Skipped (Win 7)";
      if (!isWin7) {
        patchStep("dism_scan", "running");
        opIdRef.current = baseOpId + "-ds";
        const rScan = await runStreamedCommand("DISM ScanHealth", "DISM /Online /Cleanup-Image /ScanHealth", opIdRef.current);
        if (cancelRef.current) throw new Error("__CANCELLED__");
        patchStep("dism_scan", rScan.exitCode === 0 ? "done" : "warn", `Exit ${rScan.exitCode}`);

        patchStep("dism_fix", "running");
        opIdRef.current = baseOpId + "-df";
        const rFix = await runStreamedCommand("DISM RestoreHealth", "DISM /Online /Cleanup-Image /RestoreHealth", opIdRef.current);
        if (cancelRef.current) throw new Error("__CANCELLED__");
        patchStep("dism_fix", rFix.exitCode === 0 ? "done" : "failed", `Exit ${rFix.exitCode}`);
        dismStatus = rFix.exitCode === 0 ? "Completed" : `Error ${rFix.exitCode}`;
      } else {
        patchStep("dism_scan", "skipped", "Windows 7");
        patchStep("dism_fix", "skipped", "Windows 7");
      }

      // Step 4: SFC
      patchStep("sfc", "running");
      opIdRef.current = baseOpId + "-sfc";
      const rSfc = await runStreamedCommand("SFC /scannow", "sfc /scannow", opIdRef.current);
      if (cancelRef.current) throw new Error("__CANCELLED__");
      patchStep("sfc", rSfc.exitCode === 0 ? "done" : "warn", `Exit ${rSfc.exitCode}`);

      // Step 5: CHKDSK /scan (Win 8/10/11)
      if (!isWin7) {
        patchStep("chkdsk", "running");
        opIdRef.current = baseOpId + "-chk";
        const rChk = await runStreamedCommand("CHKDSK C: /scan", "chkdsk C: /scan", opIdRef.current);
        if (cancelRef.current) throw new Error("__CANCELLED__");
        patchStep("chkdsk", rChk.exitCode === 0 ? "done" : "warn", `Exit ${rChk.exitCode}`);
      } else {
        patchStep("chkdsk", "skipped", "Use CHKDSK /f tab on Win 7");
      }

      // Step 6: Flush DNS
      patchStep("dns", "running");
      opIdRef.current = baseOpId + "-dns";
      const rDns = await runStreamedCommand("Flush DNS", "ipconfig /flushdns", opIdRef.current);
      patchStep("dns", rDns.exitCode === 0 ? "done" : "warn", `Exit ${rDns.exitCode}`);

      // Step 7: Parse CBS/DISM report
      patchStep("report", "running");
      const details = await fetchIntegrityLogDetails(startedAt).catch(() => null);
      if (details) setLogDetails(details);
      const rep = details?.repairedFiles || [];
      const unrep = details?.unrepairedFiles || [];
      patchStep("report", "done", `${rep.length} repaired, ${unrep.length} unrepaired`);

      const outcome: RepairSummary["outcome"] = unrep.length > 0 ? "unresolved" : rep.length > 0 ? "repaired" : "clean";
      const summaryAr =
        unrep.length > 0
          ? `اكتمل الإصلاح التلقائي مع بقاء ${unrep.length} ملف يحتاج تدخلًا — راجع القائمة.`
          : rep.length > 0
            ? `اكتمل الإصلاح التلقائي وتم إصلاح ${rep.length} ملف بنجاح.`
            : "اكتمل الإصلاح التلقائي بنجاح دون أعطال متبقية.";
      const summaryEn =
        unrep.length > 0
          ? `Auto Repair finished with ${unrep.length} unrepaired file(s) remaining.`
          : rep.length > 0
            ? `Auto Repair completed and repaired ${rep.length} file(s).`
            : "Auto Repair completed cleanly.";

      setSummary({
        mode: "auto",
        outcome,
        summaryAr,
        summaryEn,
        dismStatus,
        sfcStatus: `Exit ${rSfc.exitCode}`,
        repairedFiles: rep,
        unrepairedFiles: unrep,
        detectedFiles: details?.detectedFiles || [],
      });
      await recordIntegritySummary({
        mode: "auto",
        outcome,
        sfcStatus: `Exit ${rSfc.exitCode}`,
        dismStatus,
        repairedFiles: rep,
        unrepairedFiles: unrep,
        summary: lang === "ar" ? summaryAr : summaryEn,
      });
    } catch (err) {
      const cancelled = cancelRef.current || (err instanceof Error && err.message === "__CANCELLED__");
      appendLive(`\n[${cancelled ? "CANCELLED" : "ERROR"}] ${String(err)}\n`);
    } finally {
      opIdRef.current = null;
      setIsRunning(false);
      setIsStopping(false);
      setStageText("");
    }
  };

  const runChkdsk = async (mode: "scan" | "fix") => {
    setChkdskModalOpen(false);
    setChkdskRunning(true);
    setChkdskOutput(t("جارٍ تنفيذ فحص القرص...", "Running CHKDSK..."));
    const opId = "chk-" + Date.now().toString(36);
    const unsub = subscribeOperationStream(opId, (evt) => {
      if ((evt.type === "stdout" || evt.type === "stderr") && evt.data) {
        setChkdskOutput((prev) => prev + evt.data);
      }
    });
    const res = await executeWhitelistedCommand(mode === "scan" ? "chkdsk C: /scan" : "chkdsk C: /f", {
      operationId: opId,
      confirmSchedule: mode === "fix",
    });
    unsub();
    setChkdskOutput([res.stdout, res.stderr].filter(Boolean).join("\n") || `Exit code: ${res.exitCode}`);
    setChkdskRunning(false);
  };

  const handleServiceAction = async (svc: WindowsServiceItem, action: "Start" | "Stop" | "Restart") => {
    setServicesError("");
    try {
      const updated = await serviceAction(svc.name, action);
      setServices((prev) => prev.map((s) => (s.name === updated.name ? updated : s)));
    } catch (e) {
      setServicesError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDefenderScan = async () => {
    setDefenderBusy(true);
    setDefenderOut(t("جارٍ تشغيل فحص Microsoft Defender السريع...", "Running Microsoft Defender Quick Scan..."));
    const r = await runDefenderQuickScan();
    setDefenderOut([r.stdout, r.stderr, `Exit Code: ${r.exitCode}`].filter(Boolean).join("\n"));
    setDefenderBusy(false);
    void loadServicesAndDefender();
  };

  const handleConsoleRun = async () => {
    setConsoleBusy(true);
    setConsoleOut(`> ${selectedCmd}\n`);
    const opId = "cmd-" + Date.now().toString(36);
    const unsub = subscribeOperationStream(opId, (evt) => {
      if ((evt.type === "stdout" || evt.type === "stderr") && evt.data) {
        setConsoleOut((prev) => prev + evt.data);
      }
    });
    const r = await executeWhitelistedCommand(selectedCmd, { operationId: opId });
    unsub();
    setConsoleOut((prev) => prev + `\n--- Exit Code: ${r.exitCode} ---\n` + (r.stderr && !prev.includes(r.stderr) ? r.stderr : ""));
    setConsoleBusy(false);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-100">
            <Wrench className="h-5 w-5 text-cyan-400" />
            {t("فحص وإصلاح نظام التشغيل", "OS Integrity & System Repair")}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {t(
              "يكتشف الملفات التالفة بالاسم والمسار من CBS/DISM، يصلحها مع بث مباشر للمخرجات، ويدعم Windows 7 / 8 / 10 / 11.",
              "Identifies exact corrupt files from CBS/DISM logs, repairs with live streaming output, and adapts to Windows 7/8/10/11."
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-slate-900 p-1">
          {[
            { id: "integrity" as const, ar: "فحص وإصلاح الملفات", en: "File Integrity" },
            { id: "auto" as const, ar: "الإصلاح التلقائي الشامل", en: "Auto Repair" },
            { id: "disk" as const, ar: "فحص القرص (CHKDSK)", en: "Disk Check" },
            { id: "services" as const, ar: "الخدمات والحماية والأوامر", en: "Services & Console" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                subTab === item.id ? "bg-cyan-500/20 text-cyan-300" : "text-slate-400 hover:text-slate-100"
              }`}
            >
              {t(item.ar, item.en)}
            </button>
          ))}
        </div>
      </div>

      {/* SUBTAB 1: File Integrity Scan & Repair */}
      {subTab === "integrity" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Search className="h-4 w-4 text-cyan-400" />
                {t("فحص فقط (بدون تعديل)", "Scan Only (Read-Only)")}
              </div>
              <p className="mt-1.5 text-xs leading-5 text-slate-400">
                {t(
                  "يشغّل DISM ScanHealth و SFC VerifyOnly لفحص النظام واستخراج قائمة الملفات التالفة دون تعديل أي ملف.",
                  "Runs DISM ScanHealth and SFC VerifyOnly to list any corrupt system files without modifying Windows."
                )}
              </p>
              <button
                onClick={() => void runIntegrityFlow("scan")}
                disabled={isRunning}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-100 transition hover:bg-slate-700 disabled:opacity-50"
              >
                <Search className="h-4 w-4 text-cyan-400" />
                {t("بدء الفحص فقط", "Start Scan Only")}
              </button>
            </div>

            <div className="rounded-2xl border border-cyan-500/30 bg-slate-900 p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                {t("فحص وإصلاح ذكي (DISM + SFC)", "Smart Scan & Repair (DISM + SFC)")}
              </div>
              <p className="mt-1.5 text-xs leading-5 text-slate-400">
                {t(
                  "يفحص مخزن المكونات ويصلحه عبر DISM RestoreHealth ثم يصلح الملفات التالفة عبر SFC ScanNow ويطلعلك تقريرًا بكل ملف.",
                  "Scans and repairs the component store via DISM RestoreHealth, repairs protected files via SFC ScanNow, and outputs a file-level report."
                )}
              </p>
              <button
                onClick={() => void runIntegrityFlow("repair")}
                disabled={isRunning}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:from-cyan-400 hover:to-blue-500 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                {t("بدء الفحص والإصلاح", "Start Scan & Repair")}
              </button>
            </div>
          </div>

          {/* Optional Custom ISO/WIM source */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <FolderOpen className="h-4 w-4 text-cyan-400" />
                {t("استخدام مصدر إصلاح محلي (install.wim / install.esd من ISO)", "Use custom local repair source (ISO install.wim / install.esd)")}
              </span>
              <input
                type="checkbox"
                checked={customSourceEnabled}
                onChange={(e) => setCustomSourceEnabled(e.target.checked)}
                className="h-4 w-4 accent-cyan-400"
              />
            </label>
            {customSourceEnabled && (
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={customSourcePath}
                  onChange={(e) => setCustomSourcePath(e.target.value)}
                  placeholder="D:\sources\install.wim"
                  dir="ltr"
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-cyan-300 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: Smart Auto Repair */}
      {subTab === "auto" && (
        <div className="space-y-4">
          <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 md:flex-row md:items-center">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-100">
                <Zap className="h-5 w-5 text-amber-400" />
                {t("معالج الإصلاح التلقائي الشامل", "Smart Automated Windows Repair Wizard")}
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                {t(
                  "ينفذ خطوات الإصلاح بالترتيب الصحيح مع التوافق التلقائي مع Windows 7/8/10/11، ولا يتوقف إذا كانت نقاط الاستعادة معطلة.",
                  "Runs repair stages in order, adapts automatically for Windows 7/8/10/11, and warns instead of aborting if Restore Points are disabled."
                )}
              </p>
              <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={autoIncludeRestorePoint}
                  onChange={(e) => setAutoIncludeRestorePoint(e.target.checked)}
                  className="accent-cyan-400"
                />
                {t("محاولة إنشاء نقطة استعادة قبل البدء (مستحسن)", "Attempt to create a System Restore Point first (recommended)")}
              </label>
            </div>
            <button
              onClick={() => void runSmartAutoRepair()}
              disabled={isRunning}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-3 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 disabled:opacity-50"
            >
              {isRunning ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
              {isRunning ? t("جارٍ الإصلاح...", "Repairing...") : t("بدء الإصلاح التلقائي", "Start Auto Repair")}
            </button>
          </div>

          {autoSteps.length > 0 && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
              {autoSteps.map((s, idx) => (
                <div
                  key={s.id}
                  className={`rounded-xl border p-3.5 text-xs ${
                    s.status === "done"
                      ? "border-emerald-500/30 bg-emerald-950/20"
                      : s.status === "warn"
                        ? "border-amber-500/30 bg-amber-950/20"
                        : s.status === "failed"
                          ? "border-rose-500/30 bg-rose-950/20"
                          : s.status === "running"
                            ? "border-cyan-500/50 bg-cyan-950/20"
                            : "border-slate-800 bg-slate-900"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] text-slate-400">STEP {idx + 1}</span>
                    {s.status === "done" && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                    {s.status === "warn" && <AlertCircle className="h-4 w-4 text-amber-400" />}
                    {s.status === "failed" && <XCircle className="h-4 w-4 text-rose-400" />}
                    {s.status === "running" && <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />}
                  </div>
                  <div className="mt-1.5 font-bold text-slate-100">{t(s.titleAr, s.titleEn)}</div>
                  {s.note && <div className="mt-1 text-[11px] text-slate-400">{s.note}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Active Progress + Stop Bar (for Integrity & Auto tabs) */}
      {(subTab === "integrity" || subTab === "auto") && isRunning && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/40 bg-slate-900 p-4">
          <div className="flex items-center gap-3">
            <RefreshCw className="h-5 w-5 animate-spin text-cyan-400" />
            <div>
              <div className="text-sm font-bold text-slate-100">{t("العملية قيد التنفيذ (بث مباشر)", "Operation Running (Live Stream)")}</div>
              <div className="text-xs text-slate-400">{stageText}</div>
            </div>
          </div>
          <button
            onClick={() => void handleStop()}
            disabled={isStopping}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
          >
            <Square className="h-3.5 w-3.5" />
            {isStopping ? t("جارٍ الإيقاف...", "Stopping...") : t("إيقاف فوري", "Stop Now")}
          </button>
        </div>
      )}

      {/* File-Level Report Card (Repaired vs Unrepaired!) */}
      {(subTab === "integrity" || subTab === "auto") && summary && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-100">
                {summary.outcome === "clean" || summary.outcome === "repaired" ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                ) : (
                  <FileWarning className="h-5 w-5 text-amber-400" />
                )}
                {t("تقرير فحص وإصلاح النظام", "OS Integrity & Repair Report")}
              </h3>
              <p className="mt-1 text-sm text-slate-200">{t(summary.summaryAr, summary.summaryEn)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => void downloadReport("html", lang)}
                className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-500"
              >
                {t("تصدير التقرير HTML", "Export HTML Report")}
              </button>
              <button
                onClick={() => {
                  if (window.confirm(t("هل تريد إعادة تشغيل الويندوز الآن؟", "Restart Windows now?"))) {
                    void restartWindows();
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t("إعادة التشغيل", "Restart PC")}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-emerald-500/20 bg-slate-950 p-4">
              <div className="text-xs font-bold text-emerald-400">
                {t(`ملفات تم إصلاحها (${summary.repairedFiles.length})`, `Repaired Files (${summary.repairedFiles.length})`)}
              </div>
              {summary.repairedFiles.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">{t("لا توجد ملفات احتاجت إصلاحًا في هذا الفحص.", "No repaired file entries recorded.")}</p>
              ) : (
                <ul className="mt-2 max-h-48 space-y-1 overflow-auto font-mono text-[11px] text-emerald-200" dir="ltr">
                  {summary.repairedFiles.map((f, i) => (
                    <li key={i} className="break-all">✓ {f.file}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-rose-500/20 bg-slate-950 p-4">
              <div className="text-xs font-bold text-rose-400">
                {t(`ملفات لم يتم إصلاحها / تحتاج تدخل (${summary.unrepairedFiles.length + summary.detectedFiles.length})`, `Unrepaired / Flagged Files (${summary.unrepairedFiles.length + summary.detectedFiles.length})`)}
              </div>
              {summary.unrepairedFiles.length + summary.detectedFiles.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">{t("لا توجد ملفات تالفة متبقية.", "No remaining corrupt files detected.")}</p>
              ) : (
                <ul className="mt-2 max-h-48 space-y-1 overflow-auto font-mono text-[11px] text-rose-200" dir="ltr">
                  {[...summary.unrepairedFiles, ...summary.detectedFiles].map((f, i) => (
                    <li key={i} className="break-all">✕ {f.file}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {logDetails && (logDetails.dism.entries.length > 0 || logDetails.fileIssues.length > 0) && (
            <details className="text-xs">
              <summary className="cursor-pointer font-semibold text-cyan-400">
                {t("عرض تفاصيل سجلات CBS.log و DISM.log الخام", "View raw CBS.log & DISM.log entries")}
              </summary>
              <pre dir="ltr" className="mt-2 max-h-56 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
                {[...logDetails.fileIssues, ...logDetails.dism.entries].slice(-80).join("\n")}
              </pre>
            </details>
          )}
        </div>
      )}

      {/* Live Terminal Output for Integrity / Auto */}
      {(subTab === "integrity" || subTab === "auto") && (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
          <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-2.5 text-xs text-slate-300">
            <span className="flex items-center gap-2 font-semibold">
              <Terminal className="h-4 w-4 text-cyan-400" />
              {t("مخرجات أوامر ويندوز المباشرة", "Live Windows Command Output")}
            </span>
            <span className="font-mono text-[10px] text-slate-500">UTF-16LE / SSE Stream</span>
          </div>
          <pre dir="ltr" className="max-h-96 min-h-[160px] overflow-auto whitespace-pre-wrap break-words p-4 font-mono text-xs leading-5 text-cyan-200">
            {liveOutput || t("// جاهز. اختر الفحص أو الإصلاح من الأعلى لتشغيل الأوامر ومشاهدة النتائج مباشرة.", "// Ready. Select a scan or repair mode above to stream live output.")}
          </pre>
        </div>
      )}

      {/* SUBTAB 3: Disk Check (CHKDSK) */}
      {subTab === "disk" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <HardDrive className="h-4 w-4 text-emerald-400" />
                chkdsk C: /scan
              </h3>
              <p className="mt-1.5 text-xs text-slate-400">
                {t(
                  "فحص فوري لنظام الملفات على قرص C: بدون ريستارت (متاح على Windows 8 / 10 / 11).",
                  "Online non-destructive filesystem scan on C: without rebooting (Windows 8/10/11)."
                )}
              </p>
              <button
                onClick={() => void runChkdsk("scan")}
                disabled={chkdskRunning}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold text-emerald-300 hover:bg-slate-700 disabled:opacity-50"
              >
                {chkdskRunning ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                {t("تشغيل الفحص الفوري", "Run Online Scan")}
              </button>
            </div>

            <div className="rounded-2xl border border-amber-500/30 bg-slate-900 p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Calendar className="h-4 w-4 text-amber-400" />
                chkdsk C: /f
              </h3>
              <p className="mt-1.5 text-xs text-slate-400">
                {t(
                  "إصلاح أخطاء نظام الملفات على قرص C: وجدولتها تلقائيًا عند إعادة التشغيل القادمة (مع إرسال تأكيد Y تلقائيًا بعد موافقتك).",
                  "Repairs filesystem errors on C: and schedules the check for the next reboot (pipes Y automatically after confirmation)."
                )}
              </p>
              <button
                onClick={() => setChkdskModalOpen(true)}
                disabled={chkdskRunning}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <Calendar className="h-4 w-4" />
                {t("جدولة إصلاح القرص عند الريستارت", "Schedule CHKDSK Fix on Reboot")}
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
            <div className="border-b border-slate-800 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-slate-300">
              {t("مخرجات CHKDSK", "CHKDSK Output")}
            </div>
            <pre dir="ltr" className="max-h-80 min-h-[140px] overflow-auto whitespace-pre-wrap p-4 font-mono text-xs text-emerald-300">
              {chkdskOutput || "// Ready"}
            </pre>
          </div>
        </div>
      )}

      {/* SUBTAB 4: Services, Defender & Whitelisted Console */}
      {subTab === "services" && (
        <div className="space-y-5">
          {/* Services */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Cpu className="h-4 w-4 text-indigo-400" />
                {t("خدمات ويندوز الأساسية", "Core Windows Services")}
              </h3>
              <button
                onClick={() => void loadServicesAndDefender()}
                className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-300 hover:bg-slate-700"
              >
                <RefreshCw className={`h-4 w-4 ${servicesLoading ? "animate-spin" : ""}`} />
              </button>
            </div>
            {servicesError && <div className="mb-3 rounded-xl bg-rose-500/10 p-3 text-xs text-rose-300">{servicesError}</div>}
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-950 text-slate-400">
                  <tr>
                    <th className="px-3 py-2 text-start">{t("الخدمة", "Service")}</th>
                    <th className="px-3 py-2 text-start">{t("الحالة", "Status")}</th>
                    <th className="px-3 py-2 text-start">{t("التشغيل", "Startup")}</th>
                    <th className="px-3 py-2 text-end">{t("إجراءات", "Actions")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {services.map((svc) => (
                    <tr key={svc.name}>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-100">{svc.displayName}</div>
                        <div className="font-mono text-[10px] text-slate-500">{svc.name}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={svc.status === "Running" ? "text-emerald-400" : "text-slate-400"}>
                          ● {svc.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-400">{svc.startupType}</td>
                      <td className="px-3 py-2.5 text-end">
                        <div className="inline-flex gap-1.5">
                          {svc.status === "Stopped" ? (
                            <button
                              onClick={() => void handleServiceAction(svc, "Start")}
                              className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300"
                            >
                              {t("تشغيل", "Start")}
                            </button>
                          ) : (
                            !svc.isCritical && (
                              <>
                                <button
                                  onClick={() => void handleServiceAction(svc, "Stop")}
                                  className="rounded-lg bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-300"
                                >
                                  {t("إيقاف", "Stop")}
                                </button>
                                <button
                                  onClick={() => void handleServiceAction(svc, "Restart")}
                                  className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200"
                                >
                                  {t("إعادة تشغيل", "Restart")}
                                </button>
                              </>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Defender Quick Scan + Whitelisted Console */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  {t("فحص الحماية (Microsoft Defender)", "Microsoft Defender Security")}
                </h3>
                <span className={`text-xs font-bold ${defender?.realTimeProtection ? "text-emerald-400" : "text-amber-400"}`}>
                  {defender?.realTimeProtection ? t("الحماية الفورية مفعّلة", "Real-Time On") : t("غير مفعّل/غير متاح", "Inactive / N/A")}
                </span>
              </div>
              <button
                onClick={() => void handleDefenderScan()}
                disabled={defenderBusy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {defenderBusy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                {t("تشغيل فحص سريع للفيروسات", "Run Defender Quick Scan")}
              </button>
              {defenderOut && (
                <pre dir="ltr" className="max-h-40 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                  {defenderOut}
                </pre>
              )}
            </div>

            <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Terminal className="h-4 w-4 text-cyan-400" />
                {t("وحدة الأوامر الآمنة (Whitelisted Console)", "Whitelisted Command Console")}
              </h3>
              <div className="flex gap-2">
                <select
                  value={selectedCmd}
                  onChange={(e) => setSelectedCmd(e.target.value)}
                  dir="ltr"
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-cyan-300"
                >
                  {WHITELISTED_COMMANDS.map((c) => (
                    <option key={c.id} value={c.command}>
                      [{c.category}] {c.command}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => void handleConsoleRun()}
                  disabled={consoleBusy}
                  className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                  {consoleBusy ? "..." : t("تنفيذ", "Run")}
                </button>
              </div>
              {consoleOut && (
                <pre dir="ltr" className="max-h-40 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-cyan-200">
                  {consoleOut}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={chkdskModalOpen}
        title={t("تأكيد جدولة CHKDSK C: /f", "Confirm Scheduling CHKDSK C: /f")}
        message={t(
          "سيقوم التطبيق بإرسال تأكيد (Y) إلى chkdsk لجدولة فحص وإصلاح بارتيشن C: تلقائيًا عند إعادة التشغيل القادمة. هل تريد المتابعة؟",
          "This sends confirmation (Y) to chkdsk C: /f to schedule a boot-time filesystem repair on your next restart. Continue?"
        )}
        confirmLabel={t("جدولة عند الريستارت", "Schedule for Reboot")}
        cancelLabel={t("إلغاء", "Cancel")}
        onConfirm={() => void runChkdsk("fix")}
        onCancel={() => setChkdskModalOpen(false)}
      />
    </div>
  );
};
