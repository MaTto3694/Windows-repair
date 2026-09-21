import React, { useState } from 'react';
import { 
  Terminal, 
  Play, 
  Square, 
  ShieldCheck, 
  ShieldAlert, 
  Trash2, 
  Info,
  CheckCircle2,
  XCircle
} from 'lucide-react';
import { WHITELISTED_COMMANDS } from '../data/mockData';
import { executeWhitelistedCommand, createLogEntry } from '../services/api';

export const ConsoleView: React.FC = () => {
  const [selectedCommandId, setSelectedCommandId] = useState<string>(WHITELISTED_COMMANDS[0].id);
  const [customParams, setCustomParams] = useState<string>('');
  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [consoleLogs, setConsoleLogs] = useState<Array<{
    timestamp: string;
    command: string;
    stdout: string;
    stderr: string;
    exitCode: number;
    success: boolean;
  }>>([]);

  const currentWhitelisted = WHITELISTED_COMMANDS.find((c) => c.id === selectedCommandId) || WHITELISTED_COMMANDS[0];

  const handleExecute = async () => {
    const fullCmd = currentWhitelisted.command;
    setIsExecuting(true);

    const result = await executeWhitelistedCommand(fullCmd);
    setIsExecuting(false);

    const logEntry = {
      timestamp: new Date().toLocaleTimeString(),
      command: fullCmd,
      stdout: result.stdout,
      stderr: result.stderr || (result.success ? '' : result.error || 'Execution failed'),
      exitCode: result.exitCode,
      success: result.success
    };

    setConsoleLogs((prev) => [logEntry, ...prev]);

    await createLogEntry({
      operation: 'CMD_Console_Exec',
      command: fullCmd,
      exitCode: result.exitCode,
      output: result.stdout,
      errorOutput: result.stderr,
      result: result.success ? 'SUCCESS' : 'BLOCKED_OR_FAILED'
    });
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <Terminal className="w-5 h-5 text-cyan-400" />
          Whitelisted Command Line Console
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Secure, whitelisted command executor. Only pre-verified, non-destructive Windows administrative commands are permitted.
        </p>
      </div>

      {/* Command Selector Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-slate-200">Select Whitelisted Command:</label>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            Security Enforced & Sanitized
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <select
            value={selectedCommandId}
            onChange={(e) => setSelectedCommandId(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-cyan-300 font-mono focus:outline-none focus:border-cyan-500"
          >
            {WHITELISTED_COMMANDS.map((cmd) => (
              <option key={cmd.id} value={cmd.id}>
                [{cmd.category}] {cmd.command}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <button
              onClick={handleExecute}
              disabled={isExecuting}
              className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold text-xs shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              <Play className="w-4 h-4 fill-slate-950" />
              <span>{isExecuting ? 'Running Command...' : 'Execute Whitelisted Command'}</span>
            </button>

            <button
              onClick={() => setConsoleLogs([])}
              className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs transition-all"
              title="Clear Console Output"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs space-y-1">
          <div className="text-slate-300 font-semibold">{currentWhitelisted.description}</div>
          <div className="text-[11px] text-slate-500">
            Category: <strong className="text-slate-300">{currentWhitelisted.category}</strong> | Requires Admin: <strong className="text-amber-400">{currentWhitelisted.requiresAdmin ? 'YES' : 'NO'}</strong>
          </div>
        </div>
      </div>

      {/* Terminal Logs Display */}
      <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
        <div className="bg-slate-900 px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400 font-mono">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-cyan-400" />
            <span>Interactive Process Terminal (Captured STDOUT / STDERR)</span>
          </div>
          <span>History: {consoleLogs.length} Executions</span>
        </div>

        <div className="p-4 space-y-4 max-h-[480px] overflow-y-auto font-mono text-xs">
          {consoleLogs.length === 0 ? (
            <div className="text-slate-600 py-8 text-center">
              // Console history clean. Select a whitelisted command above to run.
            </div>
          ) : (
            consoleLogs.map((log, idx) => (
              <div key={idx} className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] border-b border-slate-800 pb-2">
                  <div className="flex items-center gap-2 text-cyan-400 font-bold">
                    <span>{`>`} {log.command}</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-500">
                    <span>{log.timestamp}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      log.exitCode === 0 ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'
                    }`}>
                      Exit Code: {log.exitCode}
                    </span>
                  </div>
                </div>

                <pre className="text-cyan-300 whitespace-pre-wrap leading-relaxed overflow-x-auto text-[11px]">
                  {log.stdout || log.stderr}
                </pre>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
