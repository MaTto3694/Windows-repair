import React, { useState } from 'react';
import { 
  Settings, 
  ShieldCheck, 
  Clock, 
  Terminal, 
  Check, 
  Save, 
  FolderOpen,
  Bell
} from 'lucide-react';

export const SettingsView: React.FC = () => {
  const [timeoutSec, setTimeoutSec] = useState<number>(300);
  const [requireConfirmation, setRequireConfirmation] = useState<boolean>(true);
  const [autoLogEnabled, setAutoLogEnabled] = useState<boolean>(true);
  const [logRetentionDays, setLogRetentionDays] = useState<number>(30);
  const [saved, setSaved] = useState<boolean>(false);

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="p-6 space-y-6 max-w-4xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <Settings className="w-5 h-5 text-cyan-400" />
          System Diagnostic Preferences & Safety Configuration
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Configure local application preferences. Windows command execution remains enforced by the server-side safety policy.
        </p>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
        {/* Safety & Warning Options */}
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-slate-200 border-b border-slate-800 pb-2 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Safety & Privilege Safeguards
          </h3>

          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-slate-200">Require Confirmation Dialogs</div>
              <div className="text-[11px] text-slate-400">Local UI preference. Critical operations still require their own confirmation flow and administrator privileges.</div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={requireConfirmation}
                onChange={(e) => setRequireConfirmation(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-cyan-500"></div>
            </label>
          </div>
        </div>

        {/* Process Timeout Options */}
        <div className="space-y-4 pt-4 border-t border-slate-800">
          <h3 className="text-sm font-bold text-slate-200 border-b border-slate-800 pb-2 flex items-center gap-2">
            <Clock className="w-4 h-4 text-cyan-400" />
            Command Process Timeouts
          </h3>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-slate-200">Maximum Command Timeout (Seconds)</div>
              <div className="text-[11px] text-slate-400">Local UI preference; the server enforces its own execution timeout.</div>
            </div>
            <input
              type="number"
              value={timeoutSec}
              onChange={(e) => setTimeoutSec(Number(e.target.value))}
              className="w-24 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-cyan-300 font-mono focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {/* Log Retention Options */}
        <div className="space-y-4 pt-4 border-t border-slate-800">
          <h3 className="text-sm font-bold text-slate-200 border-b border-slate-800 pb-2 flex items-center gap-2">
            <Terminal className="w-4 h-4 text-indigo-400" />
            Logging & Audit Retention
          </h3>

          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-slate-200">Automatic Log File Recording</div>
              <div className="text-[11px] text-slate-400">Server-side operation logging is always enabled. This switch is currently a local display preference.</div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={autoLogEnabled}
                onChange={(e) => setAutoLogEnabled(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-cyan-500"></div>
            </label>
          </div>
        </div>

        {/* Save Preferences Button */}
        <div className="pt-4 border-t border-slate-800 flex justify-end">
          <button
            onClick={handleSave}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold text-xs shadow-lg shadow-cyan-500/20 flex items-center gap-2 transition-all"
          >
            {saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{saved ? 'Preferences Saved!' : 'Save Preferences'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
