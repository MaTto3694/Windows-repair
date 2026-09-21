import React, { useState } from 'react';
import { 
  Search, 
  Terminal, 
  Play, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  RefreshCw, 
  FileCheck,
  Download,
  Clock
} from 'lucide-react';
import { executeWhitelistedCommand, createLogEntry } from '../services/api';

export const SystemScanView: React.FC = () => {
  const [isScanning, setIsScanning] = useState(false);
  const [scanType, setScanType] = useState<'verify' | 'scannow' | null>(null);
  const [progress, setProgress] = useState(0);
  const [outputLog, setOutputLog] = useState<string>('');
  const [scanResults, setScanResults] = useState<{
    corruptFound: boolean;
    repaired: boolean;
    remainingUnrepaired: boolean;
    summary: string;
  } | null>(null);

  const runSfcVerify = async () => {
    setIsScanning(true);
    setScanType('verify');
    setProgress(0);
    setOutputLog('Executing sfc /verifyonly...\nBeginning verification phase of system scan.\n');
    setScanResults(null);

    // Simulate progress updates
    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 90) {
          clearInterval(interval);
          return 90;
        }
        return prev + 15;
      });
    }, 400);

    const result = await executeWhitelistedCommand('sfc /verifyonly');
    clearInterval(interval);
    setProgress(100);
    setIsScanning(false);

    setOutputLog(result.stdout || result.stderr);

    const text = (result.stdout + '\n' + result.stderr).toLowerCase();
    const corruptFound = text.includes('integrity violations') || text.includes('found corrupt') || text.includes('corrupt files');
    
    setScanResults({
      corruptFound,
      repaired: false, // verifyonly does not repair
      remainingUnrepaired: corruptFound,
      summary: corruptFound
        ? 'Windows Resource Protection found integrity violations. Run sfc /scannow to automatically repair.'
        : 'Windows Resource Protection did not find any integrity violations. System files are healthy.'
    });

    await createLogEntry({
      operation: 'SFC_VerifyOnly',
      command: 'sfc /verifyonly',
      exitCode: result.exitCode,
      output: result.stdout,
      errorOutput: result.stderr,
      result: result.exitCode === 0 ? (corruptFound ? 'INTEGRITY_VIOLATIONS_FOUND' : 'PASSED') : 'FAILED'
    });
  };

  const runSfcScannow = async () => {
    setIsScanning(true);
    setScanType('scannow');
    setProgress(0);
    setOutputLog('Executing sfc /scannow...\nBeginning system scan. This process will take a few moments.\n');
    setScanResults(null);

    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 95) {
          clearInterval(interval);
          return 95;
        }
        return prev + 10;
      });
    }, 600);

    const result = await executeWhitelistedCommand('sfc /scannow');
    clearInterval(interval);
    setProgress(100);
    setIsScanning(false);

    setOutputLog(result.stdout || result.stderr);

    const text = (result.stdout + '\n' + result.stderr).toLowerCase();
    const corruptFound = text.includes('found corrupt') || text.includes('corrupt files') || text.includes('integrity violations');
    const repaired = text.includes('successfully repaired');
    const noViolations = text.includes('did not find any integrity violations');
    const remainingUnrepaired = corruptFound && !repaired;
    const commandFailed = result.exitCode !== 0;

    setScanResults({
      corruptFound,
      repaired,
      remainingUnrepaired,
      summary: commandFailed
        ? `SFC exited with code ${result.exitCode}. Review the command output.`
        : repaired
        ? 'Corrupt files were reported as successfully repaired by Windows Resource Protection.'
        : corruptFound
        ? 'Corrupt files were reported but not all were confirmed repaired. Consider running DISM RestoreHealth.'
        : noViolations
        ? 'Windows Resource Protection reported no integrity violations.'
        : 'SFC completed; review the detailed output for the exact result.'
    });

    await createLogEntry({
      operation: 'SFC_Scannow',
      command: 'sfc /scannow',
      exitCode: result.exitCode,
      output: result.stdout,
      errorOutput: result.stderr,
      result: commandFailed ? 'FAILED' : repaired ? 'REPAIRED' : corruptFound ? 'CORRUPT_UNREPAIRED' : 'PASSED'
    });
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <Search className="w-5 h-5 text-cyan-400" />
          System File Checker (SFC) Diagnostic Module
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Scan all protected system files and replace corrupted files with a cached copy located in a compressed folder at <code className="text-cyan-400 font-mono">%WinDir%\System32\dllcache</code>.
        </p>
      </div>

      {/* Action Selector Buttons */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Quick Scan Option */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-cyan-400 uppercase tracking-wider">Option 1</span>
            <span className="px-2 py-0.5 text-[10px] bg-slate-800 text-slate-300 rounded font-mono">Verify Only</span>
          </div>
          <h3 className="text-base font-bold text-slate-100">[1] Quick Scan (Verify Only)</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Performs a fast integrity check on Windows system files using <code className="text-cyan-400 bg-slate-950 px-1 py-0.5 rounded">sfc /verifyonly</code> without modifying any file on disk.
          </p>
          <button
            onClick={runSfcVerify}
            disabled={isScanning}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-semibold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {isScanning && scanType === 'verify' ? (
              <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
            ) : (
              <Play className="w-4 h-4 text-cyan-400" />
            )}
            <span>Execute Quick Verify Scan</span>
          </button>
        </div>

        {/* Full Scan & Repair Option */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Option 2</span>
            <span className="px-2 py-0.5 text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded font-mono">Auto Repair</span>
          </div>
          <h3 className="text-base font-bold text-slate-100">[2] Scan & Repair System Files</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Runs deep system verification <code className="text-emerald-400 bg-slate-950 px-1 py-0.5 rounded">sfc /scannow</code> to inspect all DLLs and automatically replace damaged or missing files.
          </p>
          <button
            onClick={runSfcScannow}
            disabled={isScanning}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {isScanning && scanType === 'scannow' ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4 fill-white" />
            )}
            <span>Execute SFC Scan & Repair</span>
          </button>
        </div>
      </div>

      {/* Execution Progress Bar */}
      {isScanning && (
        <div className="bg-slate-900 border border-cyan-500/30 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200 flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-cyan-400 animate-spin" />
              Scan Execution in Progress ({scanType === 'verify' ? 'sfc /verifyonly' : 'sfc /scannow'})
            </span>
            <span className="font-mono text-cyan-400 font-bold">{progress}%</span>
          </div>
          <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-800">
            <div 
              className="bg-gradient-to-r from-cyan-500 to-blue-500 h-full rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            ></div>
          </div>
        </div>
      )}

      {/* Results Summary Cards */}
      {scanResults && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <FileCheck className="w-4 h-4 text-cyan-400" />
            Scan Diagnostics & Integrity Status
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center gap-3">
              {scanResults.corruptFound ? (
                <AlertCircle className="w-5 h-5 text-amber-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              )}
              <div>
                <div className="text-[11px] text-slate-400">Corrupted Files Detected</div>
                <div className="text-xs font-bold text-slate-200">
                  {scanResults.corruptFound ? 'Yes (Violations Found)' : 'No (Clean Integrity)'}
                </div>
              </div>
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center gap-3">
              {scanResults.repaired ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="w-5 h-5 text-slate-500 shrink-0" />
              )}
              <div>
                <div className="text-[11px] text-slate-400">Repaired Automatically</div>
                <div className="text-xs font-bold text-slate-200">
                  {scanResults.repaired ? 'Yes (Successfully Repaired)' : 'N/A or None Required'}
                </div>
              </div>
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center gap-3">
              {scanResults.remainingUnrepaired ? (
                <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              )}
              <div>
                <div className="text-[11px] text-slate-400">Remaining Unrepaired</div>
                <div className="text-xs font-bold text-slate-200">
                  {scanResults.remainingUnrepaired ? 'Yes (DISM Repair Advised)' : '0 Files'}
                </div>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-300 bg-slate-950 p-3 rounded-xl border border-slate-800">
            <strong>Diagnostic Summary:</strong> {scanResults.summary}
          </p>
        </div>
      )}

      {/* Terminal Command Output */}
      <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="bg-slate-900 px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400 font-mono">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-cyan-400" />
            <span>Administrator: Windows System Resource Checker Output</span>
          </div>
          <span>CBS.log Windir Location</span>
        </div>
        <pre className="p-4 text-xs font-mono text-cyan-300 leading-relaxed overflow-x-auto min-h-[160px] max-h-[320px]">
          {outputLog || '// Ready to execute SFC diagnostic command...\n// Click above to initiate system file scan.'}
        </pre>
      </div>
    </div>
  );
};
