import React, { useRef, useState } from 'react';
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
  Square
} from 'lucide-react';
import {
  executeWhitelistedCommand,
  cancelWhitelistedCommand,
  createLogEntry,
  fetchSystemInfo,
  fetchIntegrityLogDetails
} from '../services/api';

type ScanMode = 'scan' | 'repair';
type ScanOutcome = 'clean' | 'issues-found' | 'repaired' | 'needs-source' | 'partial' | 'unresolved' | 'failed' | 'cancelled';

interface ScanResults {
  mode: ScanMode;
  outcome: ScanOutcome;
  summary: string;
  windowsVersion: string;
  internetStatus: string;
  dismStatus: string;
  sfcStatus: string;
}

interface IntegrityLogDetails {
  cbs: { path: string; available: boolean; entries: string[] };
  dism: { path: string; available: boolean; entries: string[] };
  fileIssues: string[];
}

class ScanCancelledError extends Error {
  constructor() {
    super('The scan was stopped by the user.');
    this.name = 'ScanCancelledError';
  }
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
  return text.includes('did not find any integrity violations') || text.includes('no integrity violations');
}

function sfcReportsRepair(output: string): boolean {
  const text = normalizeOutput(output);
  return text.includes('successfully repaired them') ||
    text.includes('successfully repaired the corrupted files') ||
    text.includes('repaired corrupt files');
}

function sfcReportsIssues(output: string): boolean {
  const text = normalizeOutput(output);
  if (sfcReportsClean(text)) return false;
  return /found corrupt files|integrity violations|repair could not be performed/.test(text);
}

function dismReportsIssues(output: string): boolean {
  const text = normalizeOutput(output);
  if (/no component store corruption detected|no corruption detected|the component store is repairable: no/.test(text)) return false;
  return /component store is repairable|component store corruption detected|corruption was detected|component store has been corrupted/.test(text);
}

export const SystemScanView: React.FC = () => {
  const [isScanning, setIsScanning] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [activeStage, setActiveStage] = useState('');
  const [activeMode, setActiveMode] = useState<ScanMode | null>(null);
  const [outputLog, setOutputLog] = useState('');
  const [scanResults, setScanResults] = useState<ScanResults | null>(null);
  const [fileLogDetails, setFileLogDetails] = useState<IntegrityLogDetails | null>(null);
  const operationIdRef = useRef<string | null>(null);
  const cancelRequestedRef = useRef(false);

  const runIntegrityWorkflow = async (mode: ScanMode) => {
    if (isScanning) return;

    const scanStartedAt = new Date().toISOString();
    const operationId = 'integrity-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    operationIdRef.current = operationId;
    cancelRequestedRef.current = false;

    setIsScanning(true);
    setIsStopping(false);
    setActiveMode(mode);
    setActiveStage('Checking Windows version and administrator permissions');
    setOutputLog('');
    setScanResults(null);
    setFileLogDetails(null);

    let transcript = '';
    let version = 'Unknown';
    let internetStatus = 'Unknown';
    let dismStatus = 'Not run';
    let sfcStatus = 'Not run';
    let dismScanOutput = '';
    let dismScanExitCode = -1;
    let restoreOutput = '';
    let restoreExitCode = -1;
    let sfcOutput = '';
    let sfcExitCode = -1;

    const ensureNotCancelled = () => {
      if (cancelRequestedRef.current) throw new ScanCancelledError();
    };

    const record = async (
      label: string,
      command: string,
      result: { success: boolean; stdout: string; stderr: string; exitCode: number }
    ): Promise<string> => {
      const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
      transcript += '\n\n========== ' + label + ' ==========\nCOMMAND: ' + command +
        '\nEXIT CODE: ' + result.exitCode + '\n' + (output || '(Windows returned no text output.)');
      setOutputLog(transcript);
      await createLogEntry({
        operation: mode === 'scan' ? 'Windows_Integrity_Scan_Only' : 'Windows_Integrity_Scan_Repair',
        command,
        exitCode: result.exitCode,
        output: result.stdout || '',
        errorOutput: result.stderr || '',
        result: result.success && result.exitCode === 0 ? 'COMMAND_COMPLETED' : 'COMMAND_REPORTED_ERROR'
      });
      return output;
    };

    const executeStep = async (label: string, command: string) => {
      ensureNotCancelled();
      const result = await executeWhitelistedCommand(command, undefined, operationId);
      const output = await record(label, command, result);
      ensureNotCancelled();
      return { result, output };
    };

    try {
      const info = await fetchSystemInfo();
      ensureNotCancelled();
      version = info.osVersion || 'Windows (version not identified)';
      const isWindows7 = /windows 7/i.test(version) || ['7600', '7601'].includes(String(info.buildNumber || ''));
      internetStatus = info.internetStatus || 'Unknown';

      if (!info.isWindows) {
        throw new Error('This operation must run on a Windows computer.');
      }
      if (!info.isAdmin) {
        throw new Error('Administrator privileges are required. Restart Trust Key Repair Center as Administrator.');
      }

      transcript = 'Windows: ' + version + '\nBuild: ' + (info.buildNumber || 'Unknown') +
        '\nInternet: ' + internetStatus +
        '\nMode: ' + (mode === 'scan' ? 'Scan only — no repair commands will run' : 'Scan and repair');
      setOutputLog(transcript);

      if (!isWindows7) {
        setActiveStage('1/2 — Scanning the Windows component store with DISM');
        const dismScan = await executeStep('DISM COMPONENT STORE SCAN', 'DISM /Online /Cleanup-Image /ScanHealth');
        dismScanOutput = dismScan.output;
        dismScanExitCode = dismScan.result.exitCode;
        dismStatus = dismScanExitCode === 0 ? 'Scan completed' : 'Scan returned an error';

        if (mode === 'repair' && !dismScan.result.success) {
          throw new Error('DISM component-store scan failed. Repair steps were not started. Check the command output for the actual error.');
        }
      } else {
        dismStatus = 'Not supported in the Windows 7 workflow';
        transcript += '\n\nWindows 7 compatibility: the modern DISM online component-store scan is not supported in this workflow.';
        setOutputLog(transcript);
      }

      if (mode === 'repair' && !isWindows7) {
        setActiveStage('2/3 — Repairing the component store from Windows servicing sources');
        const restore = await executeStep('DISM ONLINE REPAIR', 'DISM /Online /Cleanup-Image /RestoreHealth');
        restoreOutput = restore.output;
        restoreExitCode = restore.result.exitCode;
        dismStatus = restore.result.success ? 'Repair command completed' : 'Repair command reported an error';
      }

      const sfcCommand = mode === 'scan' ? 'sfc /verifyonly' : 'sfc /scannow';
      setActiveStage(mode === 'scan'
        ? (isWindows7 ? 'Checking protected system files without changing them' : '2/2 — Verifying protected system files (read-only)')
        : (isWindows7 ? 'Checking and repairing protected files using the Windows 7 local repair store' : '3/3 — Repairing and verifying protected system files'));
      const sfc = await executeStep(mode === 'scan' ? 'SFC VERIFICATION ONLY' : 'SFC SCAN AND REPAIR', sfcCommand);
      sfcOutput = sfc.output;
      sfcExitCode = sfc.result.exitCode;
      sfcStatus = sfcExitCode === 0 ? 'Command completed' : 'Command returned an error';

      if (mode === 'repair' && !isWindows7 && hasSfcUnrepairedFiles(sfcOutput) && restoreExitCode === 0) {
        setActiveStage('Running a final SFC verification after component-store repair');
        const finalSfc = await executeStep('FINAL SFC VERIFICATION', 'sfc /scannow');
        sfcOutput += '\n\n' + finalSfc.output;
        sfcExitCode = finalSfc.result.exitCode;
        sfcStatus = sfcExitCode === 0 ? 'Final command completed' : 'Final command returned an error';
      }

      ensureNotCancelled();
      setActiveStage('Reading current CBS and DISM servicing log entries');
      try {
        const details = await fetchIntegrityLogDetails(scanStartedAt);
        ensureNotCancelled();
        setFileLogDetails(details);
        const fileLogBlock = '\n\n========== FILE-LEVEL SERVICING LOG DETAILS ==========\n' +
          'CBS LOG: ' + details.cbs.path + '\n' +
          (details.fileIssues.length ? details.fileIssues.join('\n') : 'No matching file-repair entries were found in the current scan window.') +
          '\nDISM LOG: ' + details.dism.path + '\n' +
          (details.dism.entries.length ? details.dism.entries.slice(-40).join('\n') : 'No matching DISM repair/source entries were found in the current scan window.');
        transcript += fileLogBlock;
        setOutputLog(transcript);
      } catch (logError) {
        ensureNotCancelled();
        transcript += '\n\n========== SERVICING LOG READ ==========\n' +
          'Could not read CBS/DISM details: ' + String(logError);
        setOutputLog(transcript);
      }

      const missingSource = mode === 'repair' && hasMissingRepairSource(restoreOutput);
      const unresolved = mode === 'repair' && hasSfcUnrepairedFiles(sfcOutput);
      const clean = sfcReportsClean(sfcOutput);
      const repaired = mode === 'repair' && sfcReportsRepair(sfcOutput);
      const sfcIssues = sfcReportsIssues(sfcOutput);
      const componentIssues = !isWindows7 && dismReportsIssues(dismScanOutput);
      let outcome: ScanOutcome;
      let summary: string;

      if (mode === 'scan') {
        if (sfcIssues || componentIssues) {
          outcome = 'issues-found';
          summary = 'Windows reported an integrity issue. No repair commands were run. Review the DISM, SFC, and servicing-log details, then choose Scan & Repair only if you want to attempt repairs.';
        } else if (clean && (isWindows7 || dismScanExitCode === 0)) {
          outcome = isWindows7 ? 'partial' : 'clean';
          summary = isWindows7
            ? 'SFC reports no protected system-file integrity violations. The modern DISM component-store scan is not included for Windows 7, so this result covers protected files only.'
            : 'SFC reports no protected system-file integrity violations, and DISM completed its component-store scan. No repair commands were run.';
        } else {
          outcome = 'partial';
          summary = 'The scan did not return enough reliable output to confirm a clean result. No repair commands were run. Review the actual command output and error codes.';
        }
      } else if (missingSource) {
        outcome = 'needs-source';
        summary = internetStatus === 'Connected'
          ? 'DISM could not locate the required repair source despite the reported internet connection. Windows Update may be blocked, or a matching installation source may be required.'
          : 'Windows could not locate the required repair source. Connect to the internet and retry, or provide a matching Windows installation source.';
      } else if (unresolved) {
        outcome = 'unresolved';
        summary = 'Windows still reports files it could not repair. The repair is not considered successful; review the detailed SFC/DISM output and repair-source errors.';
      } else if (repaired) {
        outcome = 'repaired';
        summary = 'Windows reports that corrupted protected files were repaired. Review the full output; a file count is shown only when Windows reports one explicitly.';
      } else if (clean && !isWindows7 && restoreExitCode === 0 && sfcExitCode === 0) {
        outcome = 'clean';
        summary = 'SFC reports no protected system-file integrity violations, and the DISM repair command completed.';
      } else if (sfcExitCode !== 0 || (mode === 'repair' && !isWindows7 && restoreExitCode !== 0)) {
        outcome = 'partial';
        summary = 'At least one servicing command returned an error or incomplete result. Review its actual exit code and log entries; success has not been assumed.';
      } else {
        outcome = 'partial';
        summary = isWindows7
          ? 'The Windows 7 SFC command completed, but this workflow does not verify the component store through modern DISM servicing.'
          : 'The commands completed, but their output does not clearly confirm the final file-integrity state. Review the detailed output.';
      }

      setScanResults({ mode, outcome, summary, windowsVersion: version, internetStatus, dismStatus, sfcStatus });
    } catch (error) {
      const cancelled = error instanceof ScanCancelledError || cancelRequestedRef.current;
      const message = cancelled
        ? 'Scan stopped by user. No further stages will start.'
        : error instanceof Error ? error.message : String(error);
      transcript += '\n\n========== ' + (cancelled ? 'SCAN CANCELLED' : 'SCAN STOPPED WITH ERROR') + ' ==========\n' + message;
      setOutputLog(transcript);
      setScanResults({
        mode,
        outcome: cancelled ? 'cancelled' : 'failed',
        summary: message,
        windowsVersion: version,
        internetStatus,
        dismStatus,
        sfcStatus
      });
    } finally {
      if (operationIdRef.current === operationId) operationIdRef.current = null;
      setActiveStage('');
      setIsStopping(false);
      setIsScanning(false);
      setActiveMode(null);
    }
  };

  const stopScan = async () => {
    const operationId = operationIdRef.current;
    if (!operationId || !isScanning || isStopping) return;
    cancelRequestedRef.current = true;
    setIsStopping(true);
    setActiveStage('Stopping the active command. No additional steps will start.');
    try {
      await cancelWhitelistedCommand(operationId);
    } catch {
      // The local cancel flag still prevents the workflow from advancing after the current request.
    }
  };

  const resultStyle = (outcome: ScanOutcome) => {
    if (outcome === 'clean' || outcome === 'repaired') return 'border-emerald-700/40 bg-emerald-950/20 text-emerald-200';
    if (outcome === 'issues-found' || outcome === 'needs-source' || outcome === 'unresolved' || outcome === 'failed') {
      return 'border-rose-700/40 bg-rose-950/20 text-rose-200';
    }
    return 'border-slate-700 bg-slate-900 text-slate-200';
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-3 sm:p-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div className="max-w-3xl">
            <h2 className="flex items-center gap-2 text-xl font-bold text-slate-100">
              <ShieldCheck className="h-5 w-5 text-blue-400" />
              Windows File Integrity
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              Inspect the Windows component store and protected system files. Choose a read-only scan or explicitly start a repair. Scan Only never runs RestoreHealth or SFC repair commands.
            </p>
          </div>
          {isScanning ? (
            <button
              onClick={() => void stopScan()}
              disabled={isStopping}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-rose-800 bg-rose-950/40 px-5 py-3 text-sm font-semibold text-rose-200 transition hover:bg-rose-900/60 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isStopping ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />}
              {isStopping ? 'Stopping…' : 'Stop'}
            </button>
          ) : null}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Search className="h-4 w-4 text-blue-400" />
              Scan Only
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-400">
              Runs DISM ScanHealth and SFC VerifyOnly. It checks for reported corruption without attempting to repair system files.
            </p>
            <button
              onClick={() => void runIntegrityWorkflow('scan')}
              disabled={isScanning}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-600 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Search className="h-4 w-4" />
              Start Scan Only
            </button>
          </div>

          <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <CloudDownload className="h-4 w-4 text-blue-400" />
              Scan & Repair
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-400">
              Attempts DISM repair from Windows servicing sources, then runs SFC repair. Use this only when you want Windows to make changes.
            </p>
            <button
              onClick={() => void runIntegrityWorkflow('repair')}
              disabled={isScanning}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              Start Scan & Repair
            </button>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-xs leading-5 text-slate-400">
          Administrator privileges are required. On supported Windows versions, DISM can obtain repair content through Windows Update when needed. Windows 7 uses a limited compatibility path and does not receive the modern online DISM component-store workflow here.
        </div>
      </section>

      {isScanning && (
        <section className="flex items-start gap-3 rounded-xl border border-blue-900/60 bg-slate-900 p-4">
          <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-blue-400" />
          <div>
            <p className="text-sm font-semibold text-slate-100">
              {activeMode === 'scan' ? 'Scan in progress' : 'Scan & Repair in progress'}
            </p>
            <p className="mt-1 text-xs leading-5 text-slate-400">{activeStage || 'Preparing…'}</p>
          </div>
        </section>
      )}

      {scanResults && (
        <section className={'space-y-4 rounded-2xl border p-5 ' + resultStyle(scanResults.outcome)}>
          <div className="flex items-start gap-3">
            {scanResults.outcome === 'clean' || scanResults.outcome === 'repaired'
              ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              : scanResults.outcome === 'cancelled'
                ? <Square className="mt-0.5 h-5 w-5 shrink-0" />
                : scanResults.outcome === 'partial'
                  ? <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  : <XCircle className="mt-0.5 h-5 w-5 shrink-0" />}
            <div>
              <h3 className="text-sm font-bold">
                {scanResults.mode === 'scan' ? 'Scan Results' : 'Repair Results'}
              </h3>
              <p className="mt-1 text-sm leading-6">{scanResults.summary}</p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-lg border border-slate-700/70 bg-slate-950/60 p-3">
              <span className="text-slate-400">Windows version</span>
              <p className="mt-1 font-semibold text-slate-100">{scanResults.windowsVersion}</p>
            </div>
            <div className="rounded-lg border border-slate-700/70 bg-slate-950/60 p-3">
              <span className="text-slate-400">Internet connection</span>
              <p className="mt-1 flex items-center gap-1 font-semibold text-slate-100">
                {scanResults.internetStatus === 'Connected' ? <Wifi className="h-3.5 w-3.5 text-slate-300" /> : <WifiOff className="h-3.5 w-3.5 text-slate-400" />}
                {scanResults.internetStatus}
              </p>
            </div>
            <div className="rounded-lg border border-slate-700/70 bg-slate-950/60 p-3">
              <span className="text-slate-400">DISM / SFC</span>
              <p className="mt-1 font-semibold text-slate-100">{scanResults.dismStatus} · {scanResults.sfcStatus}</p>
            </div>
          </div>
        </section>
      )}

      {fileLogDetails && (
        <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <FileCheck2 className="h-4 w-4 text-blue-400" />
              File-Level Findings
            </h3>
            <p className="mt-1 text-xs leading-5 text-slate-400">
              These are matching entries from the Windows servicing logs. A historical repair entry does not necessarily mean the file is still damaged.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
              <p className="text-xs font-bold text-slate-200">CBS.log — protected system files</p>
              <p className="mt-1 break-all text-[10px] text-slate-500">{fileLogDetails.cbs.path}</p>
              {fileLogDetails.fileIssues.length > 0 ? (
                <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-5 text-slate-200">{fileLogDetails.fileIssues.slice(-50).join('\n')}</pre>
              ) : (
                <p className="mt-3 text-xs leading-5 text-slate-400">
                  {fileLogDetails.cbs.available
                    ? 'No matching file-repair entries were found in the readable log section.'
                    : 'CBS.log is not available on this computer.'}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
              <p className="text-xs font-bold text-slate-200">DISM.log — component store and repair source</p>
              <p className="mt-1 break-all text-[10px] text-slate-500">{fileLogDetails.dism.path}</p>
              {fileLogDetails.dism.entries.length > 0 ? (
                <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-5 text-slate-200">{fileLogDetails.dism.entries.slice(-50).join('\n')}</pre>
              ) : (
                <p className="mt-3 text-xs leading-5 text-slate-400">
                  {fileLogDetails.dism.available
                    ? 'No matching repair-source entries were found in the readable log section.'
                    : 'DISM.log is unavailable or this Windows workflow does not use modern DISM servicing.'}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Terminal className="h-4 w-4 text-blue-400" />
            Windows Command Output
          </div>
          <span className="text-[10px] text-slate-500">Actual command output and exit codes</span>
        </div>
        <pre className="max-h-[440px] min-h-[160px] overflow-auto whitespace-pre-wrap break-words p-4 text-xs leading-5 text-slate-200">
          {outputLog || 'Ready. Select Scan Only or Scan & Repair to begin.'}
        </pre>
      </section>
    </div>
  );
};
