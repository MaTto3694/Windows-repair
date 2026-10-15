import React, { useState } from 'react';
import {
  Search,
  Terminal,
  Play,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  FileCheck2,
  CloudDownload,
  Wifi,
  WifiOff,
  ShieldCheck,
  Info
} from 'lucide-react';
import { executeWhitelistedCommand, createLogEntry, fetchSystemInfo, fetchIntegrityLogDetails } from '../services/api';

type ScanOutcome = 'clean' | 'repaired' | 'needs-source' | 'partial' | 'unresolved' | 'failed';

interface ScanResults {
  outcome: ScanOutcome;
  summary: string;
  windowsVersion: string;
  internetStatus: string;
  dismStatus: string;
  sfcStatus: string;
}

function normalizeOutput(value: string): string {
  return (value || '').toLowerCase();
}

function hasMissingRepairSource(output: string): boolean {
  return /0x800f081f|0x800f0906|source files could not be found|repair source could not be found|could not download source/.test(normalizeOutput(output));
}

function hasSfcUnrepairedFiles(output: string): boolean {
  return /unable to fix some of them|unable to fix some|could not repair|cannot repair member file|could not perform the requested operation|found corrupt files but was unable to fix/.test(normalizeOutput(output));
}

function sfcReportsClean(output: string): boolean {
  const text = normalizeOutput(output);
  return text.includes('did not find any integrity violations') ||
    text.includes('no integrity violations');
}

function sfcReportsRepair(output: string): boolean {
  const text = normalizeOutput(output);
  return text.includes('successfully repaired them') ||
    text.includes('successfully repaired the corrupted files') ||
    text.includes('repaired corrupt files');
}

export const SystemScanView: React.FC = () => {
  const [isScanning, setIsScanning] = useState(false);
  const [activeStage, setActiveStage] = useState('');
  const [outputLog, setOutputLog] = useState('');
  const [scanResults, setScanResults] = useState<ScanResults | null>(null);
  const [fileLogDetails, setFileLogDetails] = useState<{
    cbs: { path: string; available: boolean; entries: string[] };
    dism: { path: string; available: boolean; entries: string[] };
    fileIssues: string[];
  } | null>(null);

  const runDeepScan = async () => {
    const scanStartedAt = new Date().toISOString();
    setIsScanning(true);
    setActiveStage('قراءة معلومات ويندوز والصلاحيات');
    setOutputLog('');
    setScanResults(null);
    setFileLogDetails(null);

    let transcript = '';
    const record = async (
      label: string,
      command: string,
      result: { success: boolean; stdout: string; stderr: string; exitCode: number }
    ) => {
      const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
      const block = '\n\n========== ' + label + ' ==========\nCOMMAND: ' + command +
        '\nEXIT CODE: ' + result.exitCode + '\n' + (output || '(Windows returned no text output.)');
      transcript += block;
      setOutputLog(transcript);
      await createLogEntry({
        operation: 'Deep_Windows_Integrity_Repair',
        command,
        exitCode: result.exitCode,
        output: result.stdout || '',
        errorOutput: result.stderr || '',
        result: result.success && result.exitCode === 0 ? 'COMMAND_COMPLETED' : 'COMMAND_REPORTED_ERROR'
      });
      return output;
    };

    try {
      const info = await fetchSystemInfo();
      const version = info.osVersion || 'Windows (version not identified)';
      const isWindows7 = /windows 7/i.test(version) || ['7600', '7601'].includes(String(info.buildNumber || ''));
      const internetStatus = info.internetStatus || 'Unknown';

      if (!info.isWindows) {
        throw new Error('لازم البرنامج نفسه يكون شغال على جهاز Windows علشان ينفّذ إصلاح ملفات النظام.');
      }
      if (!info.isAdmin) {
        throw new Error('شغّل Trust Key Repair Center بصلاحية Administrator قبل فحص وإصلاح ملفات النظام.');
      }

      setOutputLog(
        'Windows: ' + version + '\nBuild: ' + (info.buildNumber || 'Unknown') +
        '\nInternet status: ' + internetStatus +
        '\nMode: ' + (isWindows7 ? 'Windows 7 compatibility mode' : 'DISM component-store repair + SFC file verification')
      );

      let restoreOutput = '';
      let restoreExitCode = -1;
      let sfcOutput = '';
      let sfcExitCode = -1;
      let dismStatus = isWindows7 ? 'غير متاح على Windows 7 بنفس آلية الإصدارات الحديثة' : 'لم يبدأ';

      if (!isWindows7) {
        setActiveStage('1/3 — فحص مخزن مكوّنات ويندوز باستخدام DISM');
        const scan = await executeWhitelistedCommand('DISM /Online /Cleanup-Image /ScanHealth');
        await record('1 — DISM COMPONENT STORE SCAN', 'DISM /Online /Cleanup-Image /ScanHealth', scan);
        dismStatus = scan.exitCode === 0 ? 'اكتمل فحص مخزن المكوّنات' : 'فحص DISM أبلغ عن خطأ';

        setActiveStage('2/3 — محاولة إصلاح المكوّنات من مصدر ويندوز الرسمي');
        const restore = await executeWhitelistedCommand('DISM /Online /Cleanup-Image /RestoreHealth');
        restoreOutput = await record('2 — DISM ONLINE REPAIR', 'DISM /Online /Cleanup-Image /RestoreHealth', restore);
        restoreExitCode = restore.exitCode;
        dismStatus = restore.exitCode === 0 ? 'اكتمل أمر الإصلاح' : 'الإصلاح لم يكتمل؛ راجع مخرجات DISM';

        setActiveStage('3/3 — فحص ملفات النظام المحمية وإصلاح ما يمكن إصلاحه');
        const sfc = await executeWhitelistedCommand('sfc /scannow');
        sfcOutput = await record('3 — SYSTEM FILE VERIFICATION', 'sfc /scannow', sfc);
        sfcExitCode = sfc.exitCode;

        // If SFC still reports unrepaired files, retry it once after DISM successfully serviced
        // the component store. Do not loop or claim repair based only on the process exit code.
        if (hasSfcUnrepairedFiles(sfcOutput) && restoreExitCode === 0) {
          setActiveStage('فحص تأكيدي أخير بعد إصلاح مخزن المكوّنات');
          const finalSfc = await executeWhitelistedCommand('sfc /scannow');
          sfcOutput += '\n\n' + await record('FINAL SFC VERIFICATION', 'sfc /scannow (final verification)', finalSfc);
          sfcExitCode = finalSfc.exitCode;
        }
      } else {
        setActiveStage('فحص ملفات النظام المحمية على Windows 7');
        const sfc = await executeWhitelistedCommand('sfc /scannow');
        sfcOutput = await record('WINDOWS 7 SYSTEM FILE VERIFICATION', 'sfc /scannow', sfc);
        sfcExitCode = sfc.exitCode;
        dismStatus = 'إصلاح DISM عبر Windows Update غير مدعوم هنا';
        transcript += '\n\nملاحظة توافق: Windows 7 لا يدعم DISM /Online /Cleanup-Image /RestoreHealth المستخدم في الإصدارات الأحدث. لم يتم تنزيل DLLs عشوائيًا؛ أي إصلاح إضافي يتطلب مصدر صيانة مطابقًا وآمنًا لـ Windows 7.';
        setOutputLog(transcript);
      }

      setActiveStage('قراءة تفاصيل الملفات والأخطاء من سجلات CBS.log وDISM.log');
      try {
        const details = await fetchIntegrityLogDetails(scanStartedAt);
        setFileLogDetails(details);
        const fileLogBlock = '\n\n========== FILE-LEVEL SERVICING LOG DETAILS ==========\n' +
          'CBS LOG: ' + details.cbs.path + '\n' +
          (details.fileIssues.length ? details.fileIssues.join('\n') : 'No matching file-repair lines were found in the recent CBS log tail.') +
          '\nDISM LOG: ' + details.dism.path + '\n' +
          (details.dism.entries.length ? details.dism.entries.slice(-40).join('\n') : 'No matching DISM repair/source lines were found in the recent log tail.');
        transcript += fileLogBlock;
        setOutputLog(transcript);
      } catch (logError) {
        transcript += '\n\n========== SERVICING LOG READ ==========\n' +
          'Windows command results are available, but the CBS/DISM log details could not be read: ' +
          String(logError);
        setOutputLog(transcript);
      }

      const missingSource = hasMissingRepairSource(restoreOutput);
      const unresolved = hasSfcUnrepairedFiles(sfcOutput);
      const clean = sfcReportsClean(sfcOutput);
      const repaired = sfcReportsRepair(sfcOutput);
      let outcome: ScanOutcome;
      let summary: string;

      if (isWindows7 && unresolved) {
        outcome = 'needs-source';
        summary = 'تم العثور على ملفات لم يتمكن Windows 7 من إصلاحها من المخزن المحلي. يلزم مصدر إصلاح مطابق وآمن أو أداة صيانة متوافقة مع Windows 7.';
      } else if (missingSource) {
        outcome = 'needs-source';
        summary = internetStatus === 'Connected'
          ? 'DISM لم يجد ملفات الإصلاح المطلوبة رغم توفر الاتصال المبلّغ عنه. راجع مخرجات DISM؛ قد يكون الوصول إلى Windows Update محجوبًا أو قد يلزم مصدر مطابق لنفس إصدار وبنية ويندوز.'
          : 'تعذّر العثور على ملفات الإصلاح المطلوبة من المصدر المحلي. اتصل بالإنترنت وأعد المحاولة، أو استخدم وسيط تثبيت مطابقًا لإصدار ويندوز وبنيته.';
      } else if (unresolved) {
        outcome = 'unresolved';
        summary = 'ما زالت هناك ملفات أبلغ SFC أنه لم يستطع إصلاحها. لا نعتبر الإصلاح ناجحًا؛ راجع تفاصيل SFC وDISM ومصدر الإصلاح.';
      } else if (clean && isWindows7) {
        outcome = 'partial';
        summary = 'أفاد SFC بعدم وجود مخالفات في ملفات النظام المحمية. لكن مسار فحص وإصلاح مخزن المكوّنات عبر DISM Online غير متاح لويندوز 7 في هذه الأداة، لذلك لم يتم تأكيد سلامة مخزن المكوّنات.';
      } else if (clean && restoreExitCode === 0) {
        outcome = 'clean';
        summary = 'أفاد SFC بعدم وجود مخالفات في سلامة ملفات النظام المحمية، واكتمل أمر DISM. لم تُسجّل نتيجة تثبت وجود ملفات تحتاج إلى إصلاح.';
      } else if (repaired && !unresolved) {
        outcome = 'repaired';
        summary = 'أفاد Windows بأنه أصلح ملفات تالفة. راجع المخرجات الكاملة؛ لا يتم عرض عدد ملفات مُصلَحة إلا إذا أعلنه Windows صراحةً.';
      } else if (clean && (restoreExitCode !== 0 || (isWindows7 && sfcExitCode !== 0))) {
        outcome = 'partial';
        summary = 'أفاد SFC أن ملفات النظام المحمية سليمة، لكن جزءًا من فحص/إصلاح المكوّنات لم يكتمل. الحالة جزئية وليست نجاحًا كاملًا.';
      } else if (sfcExitCode !== 0 || (!isWindows7 && restoreExitCode !== 0)) {
        outcome = 'partial';
        summary = 'أبلغ أحد أوامر الصيانة عن خطأ، والنتيجة غير مكتملة. افتح المخرجات لمعرفة رمز الخطأ ومصدر الإصلاح المطلوب.';
      } else {
        outcome = 'partial';
        summary = 'الأوامر انتهت، لكن النص الذي أعاده ويندوز لا يسمح بتأكيد أن الملفات سليمة أو أن الإصلاح اكتمل. راجع سجل الأوامر بدل افتراض النجاح.';
      }

      setScanResults({
        outcome,
        summary,
        windowsVersion: version,
        internetStatus,
        dismStatus,
        sfcStatus: sfcExitCode === 0 ? 'اكتمل الأمر؛ النتيجة موضحة في المخرجات' : 'أبلغ عن خطأ أو نتيجة تحتاج مراجعة'
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      transcript += '\n\n========== SCAN STOPPED ==========\n' + message;
      setOutputLog(transcript);
      setScanResults({
        outcome: 'failed',
        summary: message,
        windowsVersion: 'غير معروف',
        internetStatus: 'غير معروف',
        dismStatus: 'لم يكتمل',
        sfcStatus: 'لم يكتمل'
      });
    } finally {
      setActiveStage('');
      setIsScanning(false);
    }
  };

  const outcomeStyle = scanResults?.outcome === 'clean' || scanResults?.outcome === 'repaired'
    ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-300'
    : scanResults?.outcome === 'needs-source' || scanResults?.outcome === 'unresolved' || scanResults?.outcome === 'failed'
      ? 'border-rose-500/30 bg-rose-950/20 text-rose-300'
      : 'border-amber-500/30 bg-amber-950/20 text-amber-300';

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-3 sm:p-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-3xl">
            <h2 className="flex items-center gap-2 text-xl font-bold text-slate-100">
              <ShieldCheck className="h-5 w-5 text-cyan-400" />
              Deep Windows Integrity Scan & Repair
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              فحص فعلي لمخزن مكوّنات ويندوز وملفات النظام المحمية. على Windows 8.1/10/11، يستخدم DISM مصدر الصيانة الرسمي الافتراضي (Windows Update عند الحاجة) ثم يفحص SFC الملفات المحمية ويتحقق من نتيجة الإصلاح.
            </p>
          </div>
          <button
            onClick={() => void runDeepScan()}
            disabled={isScanning}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-cyan-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isScanning ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {isScanning ? 'الفحص والإصلاح شغال...' : 'ابدأ الفحص والإصلاح الكامل'}
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Search className="h-4 w-4 text-cyan-400" />
              1. فحص مخزن المكوّنات
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-400">DISM /ScanHealth يفحص تلف مخزن WinSxS بدل الاكتفاء بفحص SFC.</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <CloudDownload className="h-4 w-4 text-cyan-400" />
              2. محاولة الإصلاح من مصدر موثوق
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-400">DISM /RestoreHealth يستخدم Windows Update كمصدر افتراضي عند الحاجة؛ لا ينزّل DLLs عشوائيًا.</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <FileCheck2 className="h-4 w-4 text-cyan-400" />
              3. فحص ملفات النظام نفسها
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-400">SFC خطوة تحقق وإصلاح للملفات المحمية في نهاية العملية، وليس الفحص الوحيد.</p>
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-blue-500/20 bg-blue-950/20 p-3 text-xs leading-5 text-blue-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            يجب تشغيل البرنامج كمسؤول. إذا لم يتوفر الإنترنت، قد يحاول DISM الإصلاح من الملفات المحلية؛ وإذا لم يجد المصدر المطلوب سيعرض رمز الخطأ بدل الادعاء بأن الإصلاح نجح. Windows 7 لا يدعم مسار DISM Online Repair نفسه، لذلك يستخدم وضع توافق محدودًا ويُظهر هذه الحدود بوضوح.
          </p>
        </div>
      </div>

      {isScanning && (
        <div className="flex items-center gap-3 rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-4">
          <RefreshCw className="h-5 w-5 shrink-0 animate-spin text-cyan-300" />
          <div>
            <p className="text-sm font-semibold text-slate-100">جاري تنفيذ أدوات الصيانة الحقيقية في ويندوز</p>
            <p className="mt-1 text-xs text-cyan-200">{activeStage || 'تحضير الفحص...'}</p>
          </div>
        </div>
      )}

      {scanResults && (
        <div className={'space-y-4 rounded-2xl border p-5 ' + outcomeStyle}>
          <div className="flex items-start gap-3">
            {scanResults.outcome === 'clean' || scanResults.outcome === 'repaired'
              ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              : scanResults.outcome === 'needs-source' || scanResults.outcome === 'unresolved' || scanResults.outcome === 'failed'
                ? <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
                : <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />}
            <div>
              <h3 className="text-sm font-bold">نتيجة الفحص</h3>
              <p className="mt-1 text-sm leading-6">{scanResults.summary}</p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-xl border border-slate-700/70 bg-slate-950/60 p-3">
              <span className="text-slate-400">إصدار ويندوز</span>
              <p className="mt-1 font-semibold text-slate-100">{scanResults.windowsVersion}</p>
            </div>
            <div className="rounded-xl border border-slate-700/70 bg-slate-950/60 p-3">
              <span className="text-slate-400">الاتصال بالإنترنت</span>
              <p className="mt-1 flex items-center gap-1 font-semibold text-slate-100">
                {scanResults.internetStatus === 'Connected' ? <Wifi className="h-3.5 w-3.5 text-emerald-400" /> : <WifiOff className="h-3.5 w-3.5 text-amber-400" />}
                {scanResults.internetStatus === 'Connected' ? 'متصل حسب فحص الاتصال' : scanResults.internetStatus}
              </p>
            </div>
            <div className="rounded-xl border border-slate-700/70 bg-slate-950/60 p-3">
              <span className="text-slate-400">حالة DISM / SFC</span>
              <p className="mt-1 font-semibold text-slate-100">{scanResults.dismStatus} — {scanResults.sfcStatus}</p>
            </div>
          </div>
        </div>
      )}

      {fileLogDetails && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <FileCheck2 className="h-4 w-4 text-cyan-400" />
              تفاصيل الملفات من سجلات ويندوز
            </h3>
            <p className="mt-1 text-xs leading-5 text-slate-400">
              هذه أسطر فعلية من سجلات الصيانة. قد تسجل السجلات عمليات إصلاح ناجحة أو ملفات تعذّر إصلاحها؛ وجود سطر وحده لا يعني أن المشكلة ما زالت موجودة.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
              <p className="text-xs font-bold text-slate-200">CBS.log — ملفات النظام المحمية</p>
              <p className="mt-1 break-all text-[10px] text-slate-500">{fileLogDetails.cbs.path}</p>
              {fileLogDetails.fileIssues.length > 0 ? (
                <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-5 text-amber-200">{fileLogDetails.fileIssues.slice(-50).join('\n')}</pre>
              ) : (
                <p className="mt-3 text-xs leading-5 text-slate-400">
                  {fileLogDetails.cbs.available
                    ? 'لم نعثر على سطور إصلاح أو ملفات يتعذر إصلاحها ضمن الجزء المقروء من السجل. هذا ليس عدًّا لكل ملفات ويندوز.'
                    : 'ملف CBS.log غير متاح للقراءة على هذا الجهاز.'}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
              <p className="text-xs font-bold text-slate-200">DISM.log — مخزن المكوّنات ومصدر الإصلاح</p>
              <p className="mt-1 break-all text-[10px] text-slate-500">{fileLogDetails.dism.path}</p>
              {fileLogDetails.dism.entries.length > 0 ? (
                <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-5 text-cyan-200">{fileLogDetails.dism.entries.slice(-50).join('\n')}</pre>
              ) : (
                <p className="mt-3 text-xs leading-5 text-slate-400">
                  {fileLogDetails.dism.available
                    ? 'لم نعثر على أسطر تطابق أخطاء المصدر أو إصلاح المكوّنات ضمن الجزء المقروء من السجل.'
                    : 'ملف DISM.log غير متاح أو هذا الإصدار لا يستخدم مسار DISM الحديث.'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Terminal className="h-4 w-4 text-cyan-400" />
            مخرجات أوامر ويندوز الفعلية
          </div>
          <span className="text-[10px] text-slate-400">DISM.log و CBS.log متاحان للمراجعة داخل ويندوز</span>
        </div>
        <pre className="max-h-[440px] min-h-[180px] overflow-auto whitespace-pre-wrap break-words p-4 text-xs leading-5 text-cyan-100">
          {outputLog || 'جاهز. اضغط "ابدأ الفحص والإصلاح الكامل" لتنفيذ الفحص الفعلي.'}
        </pre>
      </div>
    </div>
  );
};
