import React, { useState } from 'react';
import { 
  Wrench, 
  Terminal, 
  Play, 
  FolderOpen, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw,
  Layers,
  HardDrive
} from 'lucide-react';
import { executeWhitelistedCommand, createLogEntry } from '../services/api';

export const SystemRepairView: React.FC = () => {
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [terminalOutput, setTerminalOutput] = useState('');
  const [repairSourcePath, setRepairSourcePath] = useState('');
  const [customSourceEnabled, setCustomSourceEnabled] = useState(false);

  const [componentStoreStats, setComponentStoreStats] = useState<{
    actualSize: string;
    reclaimablePackages: string;
    cleanupRecommended: string;
    repairStatus: string;
  } | null>(null);

  // [3] DISM Health Check
  const runHealthCheck = async () => {
    setActiveAction('dism-check');
    setProgress(0);
    setTerminalOutput('Step 1/2: Executing DISM /CheckHealth...\n');

    try {
      const checkResult = await executeWhitelistedCommand('DISM /Online /Cleanup-Image /CheckHealth');
      let log = '--- DISM CHECKHEALTH OUTPUT ---\n' + checkResult.stdout + (checkResult.stderr ? '\nSTDERR:\n' + checkResult.stderr : '') + '\n\nStep 2/2: Executing DISM /ScanHealth...\n';
      setTerminalOutput(log);
      setProgress(50);

      const scanResult = await executeWhitelistedCommand('DISM /Online /Cleanup-Image /ScanHealth');
      log += '--- DISM SCANHEALTH OUTPUT ---\n' + scanResult.stdout + (scanResult.stderr ? '\nSTDERR:\n' + scanResult.stderr : '') + '\n';
      setTerminalOutput(log);
      setProgress(100);

      const output = (checkResult.stdout + '\n' + checkResult.stderr + '\n' + scanResult.stdout + '\n' + scanResult.stderr).toLowerCase();
      const checksSucceeded = checkResult.success && checkResult.exitCode === 0 && scanResult.success && scanResult.exitCode === 0;
      const cleanSignal = /no component store corruption detected|no corruption (?:was )?detected/.test(output);
      const explicitRepairableSignal = /the component store is repairable|the component store is not repairable|the component store cannot be repaired|repairable corruption/.test(output);
      const corruptionSignal = explicitRepairableSignal || (!cleanSignal && /corruption (?:was|has been) detected/.test(output));
      const resultState = corruptionSignal
        ? 'CORRUPTION_INDICATED'
        : checksSucceeded && cleanSignal
          ? 'HEALTHY'
          : !checksSucceeded
            ? 'DIAGNOSTIC_FAILED'
            : 'INCONCLUSIVE';

      await createLogEntry({
        operation: 'DISM_Health_Check',
        command: 'DISM CheckHealth & ScanHealth',
        exitCode: checksSucceeded ? 0 : (scanResult.exitCode || checkResult.exitCode || 1),
        output: log,
        errorOutput: [checkResult.stderr, scanResult.stderr].filter(Boolean).join('\n'),
        result: resultState
      });
    } catch (error) {
      const message = String(error);
      setTerminalOutput((current) => current + '\nDISM diagnostic failed: ' + message);
      await createLogEntry({
        operation: 'DISM_Health_Check',
        command: 'DISM CheckHealth & ScanHealth',
        exitCode: 1,
        output: message,
        errorOutput: message,
        result: 'DIAGNOSTIC_FAILED'
      });
    } finally {
      setActiveAction(null);
    }
  };

  // [4] DISM Repair
  const runRestoreHealth = async () => {
    setActiveAction('dism-repair');
    setProgress(0);

    const baseCmd = 'DISM /Online /Cleanup-Image /RestoreHealth';
    const customSource = customSourceEnabled && repairSourcePath.trim() ? repairSourcePath.trim() : undefined;
    setTerminalOutput('Executing ' + baseCmd + (customSource ? ' (Custom Source: ' + customSource + ')' : '') + '...\nThis operation can take 5-15 minutes.\n');

    const interval = setInterval(() => {
      setProgress((prev) => (prev >= 90 ? 90 : prev + 10));
    }, 800);

    try {
      const dismResult = await executeWhitelistedCommand(baseCmd, customSource);
      setProgress(75);

      let log = '--- DISM RESTOREHEALTH OUTPUT ---\n' + dismResult.stdout + (dismResult.stderr ? '\nSTDERR:\n' + dismResult.stderr : '') + '\n\nExecuting follow-up sfc /scannow to confirm file integrity...\n';
      setTerminalOutput(log);

      const sfcResult = await executeWhitelistedCommand('sfc /scannow');
      log += '--- SFC FOLLOW-UP OUTPUT ---\n' + sfcResult.stdout + (sfcResult.stderr ? '\nSTDERR:\n' + sfcResult.stderr : '') + '\n';
      setTerminalOutput(log);

      const dismSucceeded = dismResult.success && dismResult.exitCode === 0;
      const sfcSucceeded = sfcResult.success && sfcResult.exitCode === 0;
      const operationResult = !dismSucceeded
        ? 'DISM_REPAIR_FAILED'
        : sfcSucceeded
          ? 'DISM_AND_SFC_COMPLETED'
          : 'DISM_COMPLETED_SFC_FAILED';

      await createLogEntry({
        operation: 'DISM_RestoreHealth_SFC',
        command: baseCmd + (customSource ? ' (Custom Source: ' + customSource + ')' : ''),
        exitCode: !dismSucceeded ? dismResult.exitCode : sfcResult.exitCode,
        output: log,
        errorOutput: [dismResult.stderr, sfcResult.stderr].filter(Boolean).join('\n'),
        result: operationResult
      });
    } catch (error) {
      const message = String(error);
      setTerminalOutput((current) => current + '\nRepair operation failed: ' + message);
      await createLogEntry({
        operation: 'DISM_RestoreHealth_SFC',
        command: baseCmd,
        exitCode: 1,
        output: message,
        errorOutput: message,
        result: 'REPAIR_FAILED'
      });
    } finally {
      clearInterval(interval);
      setProgress(100);
      setActiveAction(null);
    }
  };

  // [5] Component Store Repair
  const runComponentStoreRepair = async () => {
    setActiveAction('store-repair');
    setProgress(10);
    setTerminalOutput('Analyzing WinSxS Component Store...\n');

    const analysis = await executeWhitelistedCommand('DISM /Online /Cleanup-Image /AnalyzeComponentStore');
    let result = analysis;
    let log = `--- COMPONENT STORE ANALYSIS ---\n${result.stdout}\n\nCleaning superseded packages...\n`;
    setTerminalOutput(log);
    setProgress(60);

    const cleanup = await executeWhitelistedCommand('DISM /Online /Cleanup-Image /StartComponentCleanup');
    result = cleanup;
    log += `--- COMPONENT STORE CLEANUP ---\n${result.stdout}\n`;
    setTerminalOutput(log);
    setProgress(100);
    setActiveAction(null);

    const analysisText = analysis.stdout || '';
    const cleanupSucceeded = cleanup.success && cleanup.exitCode === 0;
    const sizeMatch = analysisText.match(/Actual Size of Component Store\s*:\s*([^\r\n]+)/i);
    const reclaimMatch = analysisText.match(/Number of Reclaimable Packages\s*:\s*([^\r\n]+)/i);
    const recommendedMatch = analysisText.match(/Component Store Cleanup Recommended\s*:\s*([^\r\n]+)/i);
    setComponentStoreStats({
      actualSize: sizeMatch?.[1]?.trim() || 'Not reported',
      reclaimablePackages: reclaimMatch?.[1]?.trim() || 'Not reported',
      cleanupRecommended: recommendedMatch?.[1]?.trim() || 'Not reported',
      repairStatus: cleanupSucceeded ? 'Completed (exit code 0)' : 'Failed (exit code ' + result.exitCode + ')'
    });

    await createLogEntry({
      operation: 'Component_Store_Repair',
      command: 'DISM AnalyzeComponentStore & StartComponentCleanup',
      exitCode: cleanup.exitCode,
      output: log,
      errorOutput: [analysis.stderr, cleanup.stderr].filter(Boolean).join('\n'),
      result: cleanup.exitCode === 0 ? 'COMPLETED' : 'FAILED'
    });
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <Wrench className="w-5 h-5 text-blue-400" />
          Deployment Image Servicing and Management (DISM)
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Repair Windows images, repair the component store (WinSxS), and fix corrupted installation files using official DISM servicing.
        </p>
      </div>

      {/* DISM Repair Source Picker */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-slate-100">DISM Repair Source Selector (Optional ISO / WIM)</h3>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input 
              type="checkbox" 
              checked={customSourceEnabled} 
              onChange={(e) => setCustomSourceEnabled(e.target.checked)} 
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-cyan-500"></div>
            <span className="ml-2 text-xs font-semibold text-slate-300">Custom Repair Source</span>
          </label>
        </div>

        {customSourceEnabled && (
          <div className="space-y-2 pt-2 border-t border-slate-800">
            <label className="text-xs text-slate-400">Path to <code className="text-cyan-400 font-mono">install.wim</code> or <code className="text-cyan-400 font-mono">install.esd</code> from Windows ISO:</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={repairSourcePath}
                onChange={(e) => setRepairSourcePath(e.target.value)}
                placeholder="D:\sources\install.wim"
                className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-cyan-300 focus:outline-none focus:border-cyan-500"
              />
              <button 
                onClick={() => setRepairSourcePath('D:\\sources\\install.wim')}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 border border-slate-700"
              >
                Set Example Path
              </button>
            </div>
            <p className="text-[11px] text-amber-400/90">
              ⚠️ Ensure the repair source matches your exact Windows version and build number.
            </p>
          </div>
        )}
      </div>

      {/* Main Repair Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* [3] Health Check */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <span className="text-xs font-bold text-cyan-400 uppercase tracking-wider">Module 3</span>
          <h3 className="text-sm font-bold text-slate-100">[3] DISM Health Check</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Executes <code className="text-cyan-400 bg-slate-950 px-1 py-0.5 rounded">CheckHealth</code> then <code className="text-cyan-400 bg-slate-950 px-1 py-0.5 rounded">ScanHealth</code> to test whether corruption is present.
          </p>
          <button
            onClick={runHealthCheck}
            disabled={activeAction !== null}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-semibold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {activeAction === 'dism-check' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 text-cyan-400" />}
            <span>Run Health Check</span>
          </button>
        </div>

        {/* [4] Restore Health */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <span className="text-xs font-bold text-blue-400 uppercase tracking-wider">Module 4</span>
          <h3 className="text-sm font-bold text-slate-100">[4] DISM RestoreHealth</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Executes <code className="text-blue-400 bg-slate-950 px-1 py-0.5 rounded">RestoreHealth</code> to repair component store followed by <code className="text-blue-400 bg-slate-950 px-1 py-0.5 rounded">sfc /scannow</code> verification.
          </p>
          <button
            onClick={runRestoreHealth}
            disabled={activeAction !== null}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {activeAction === 'dism-repair' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Wrench className="w-4 h-4" />}
            <span>Execute Image Repair</span>
          </button>
        </div>

        {/* [5] Component Store */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Module 5</span>
          <h3 className="text-sm font-bold text-slate-100">[5] Component Store Cleanup</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Performs WinSxS store analysis and cleanup <code className="text-indigo-400 bg-slate-950 px-1 py-0.5 rounded">StartComponentCleanup</code> to reclaim disk space.
          </p>
          <button
            onClick={runComponentStoreRepair}
            disabled={activeAction !== null}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 font-semibold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {activeAction === 'store-repair' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4 text-indigo-400" />}
            <span>Cleanup Component Store</span>
          </button>
        </div>
      </div>

      {/* Component Store Stats Display */}
      {componentStoreStats && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            Component Store Cleanup Report
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
              <span className="text-slate-400 text-[11px]">Actual WinSxS Size</span>
              <div className="font-bold text-slate-200 mt-1">{componentStoreStats.actualSize}</div>
            </div>
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
              <span className="text-slate-400 text-[11px]">Reclaimable Packages</span>
              <div className="font-bold text-amber-400 mt-1">{componentStoreStats.reclaimablePackages}</div>
            </div>
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
              <span className="text-slate-400 text-[11px]">Cleanup Recommended</span>
              <div className="font-bold text-cyan-400 mt-1">{componentStoreStats.cleanupRecommended}</div>
            </div>
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
              <span className="text-slate-400 text-[11px]">Cleanup Status</span>
              <div className={`font-bold mt-1 ${componentStoreStats.repairStatus.startsWith('Completed') ? 'text-emerald-400' : 'text-rose-400'}`}>{componentStoreStats.repairStatus}</div>
            </div>
          </div>
        </div>
      )}

      {/* Terminal Output */}
      <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="bg-slate-900 px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400 font-mono">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-blue-400" />
            <span>Administrator: Deployment Image Servicing and Management Tool</span>
          </div>
          {activeAction && <span className="text-cyan-400 font-bold">{progress}% Completed</span>}
        </div>
        <pre className="p-4 text-xs font-mono text-blue-300 leading-relaxed overflow-x-auto min-h-[180px] max-h-[340px]">
          {terminalOutput || '// Ready for DISM image diagnostics...\n// Select an operation above.'}
        </pre>
      </div>
    </div>
  );
};
