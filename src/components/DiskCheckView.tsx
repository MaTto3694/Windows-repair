import React, { useState } from 'react';
import { 
  HardDrive, 
  Terminal, 
  Play, 
  AlertTriangle, 
  Calendar, 
  CheckCircle2, 
  RefreshCw,
  Clock
} from 'lucide-react';
import { executeWhitelistedCommand, createLogEntry } from '../services/api';
import { ConfirmationModal } from './ConfirmationModal';

export const DiskCheckView: React.FC = () => {
  const [isRunning, setIsRunning] = useState(false);
  const [terminalOutput, setTerminalOutput] = useState('');
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [scheduledSuccess, setScheduledSuccess] = useState(false);

  const runChkdskScan = async () => {
    setIsRunning(true);
    setTerminalOutput('Executing chkdsk C: /scan...\nExamining basic file system structure...\n');

    const result = await executeWhitelistedCommand('chkdsk C: /scan');
    setIsRunning(false);
    const output = result.stdout || result.stderr;
    setTerminalOutput(output);

    await createLogEntry({
      operation: 'CHKDSK_Scan',
      command: 'chkdsk C: /scan',
      exitCode: result.exitCode,
      output: result.stdout,
      errorOutput: result.stderr,
      result: result.exitCode === 0 ? 'COMPLETED' : 'FAILED'
    });
  };

  const handleChkdskFixClick = () => {
    // Show confirmation modal asking user if they want to attempt fix and schedule on reboot if locked
    setIsScheduleModalOpen(true);
  };

  const confirmScheduleChkdsk = async () => {
    setIsScheduleModalOpen(false);
    setIsRunning(true);
    setTerminalOutput('Executing chkdsk C: /f...\nChecking volume lock status...\n');

    const result = await executeWhitelistedCommand('chkdsk C: /f');
    setIsRunning(false);
    
    let output = result.stdout || result.stderr;
    const lower = output.toLowerCase();
    const scheduled = result.exitCode === 0 && (lower.includes('schedule') || lower.includes('cannot lock current drive') || lower.includes('would you like to schedule'));
    const completed = result.exitCode === 0 && !scheduled;

    if (scheduled) {
      setScheduledSuccess(true);
      output += '\n\n[CONFIRMED] Windows reported that CHKDSK scheduling is required/accepted for the next reboot.';
    } else if (completed) {
      setScheduledSuccess(false);
      output += '\n\n[COMPLETED] CHKDSK /f finished without requesting a reboot.';
    } else {
      setScheduledSuccess(false);
      output += '\n\n[FAILED] CHKDSK /f did not complete successfully. Review the output above.';
    }

    setTerminalOutput(output);

    await createLogEntry({
      operation: 'CHKDSK_Fix',
      command: 'chkdsk C: /f',
      exitCode: result.exitCode,
      output,
      errorOutput: result.stderr,
      result: scheduled ? 'SCHEDULED_FOR_REBOOT' : completed ? 'COMPLETED' : 'FAILED'
    });
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <HardDrive className="w-5 h-5 text-emerald-400" />
          Disk Check & File System Repair (CHKDSK)
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Detect and repair physical drive bad sectors, bad clusters, lost allocation units, and file system metadata errors on volume C:.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* CHKDSK /scan */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Online Mode</span>
            <span className="px-2 py-0.5 text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded font-mono">Non-Destructive</span>
          </div>
          <h3 className="text-sm font-bold text-slate-100">chkdsk C: /scan</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Runs an online non-intrusive scan while Windows is active. Checks indexing, security descriptors, and folder structure without locking the drive.
          </p>
          <button
            onClick={runChkdskScan}
            disabled={isRunning}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 font-semibold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {isRunning ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 text-emerald-400" />}
            <span>Run Online Disk Scan</span>
          </button>
        </div>

        {/* CHKDSK /f */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">Fix Mode</span>
            <span className="px-2 py-0.5 text-[10px] bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded font-mono">Requires Reboot</span>
          </div>
          <h3 className="text-sm font-bold text-slate-100">chkdsk C: /f</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Fixes errors on drive C:. If volume C: is currently in use by Windows, prompts for explicit user permission to schedule execution upon system restart.
          </p>
          <button
            onClick={handleChkdskFixClick}
            disabled={isRunning}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {isRunning ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Calendar className="w-4 h-4" />}
            <span>Schedule CHKDSK Fix Mode</span>
          </button>
        </div>
      </div>

      {/* Scheduled Success Notification Banner */}
      {scheduledSuccess && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4 flex items-center gap-3 text-emerald-300 text-xs">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <div>
            <strong>Disk Check Scheduled Successfully!</strong>
            <p className="text-[11px] text-emerald-400/80 mt-0.5">
              Windows will execute CHKDSK C: /f automatically during the next boot up sequence before loading system background processes.
            </p>
          </div>
        </div>
      )}

      {/* Terminal Output */}
      <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="bg-slate-900 px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400 font-mono">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-emerald-400" />
            <span>Administrator: Windows Disk Check Diagnostic Output</span>
          </div>
          <span>Drive C: Volume Status</span>
        </div>
        <pre className="p-4 text-xs font-mono text-emerald-300 leading-relaxed overflow-x-auto min-h-[160px] max-h-[320px]">
          {terminalOutput || '// Ready to perform disk check...\n// Select an option above.'}
        </pre>
      </div>

      {/* Reboot Schedule Modal */}
      <ConfirmationModal
        isOpen={isScheduleModalOpen}
        title="Schedule Disk Check on Next Restart?"
        message="The system drive C: is currently locked by active Windows processes. CHKDSK cannot dismount volume C: while Windows is running. Would you like to schedule a full disk check and repair for the next system restart?"
        confirmLabel="Schedule for Next Reboot"
        cancelLabel="Cancel"
        onConfirm={confirmScheduleChkdsk}
        onCancel={() => setIsScheduleModalOpen(false)}
      />
    </div>
  );
};
