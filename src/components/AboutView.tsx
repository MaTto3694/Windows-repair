import React from 'react';
import { 
  Info, 
  ShieldCheck, 
  Wrench, 
  Terminal, 
  CheckCircle2, 
  FileText,
  Lock
} from 'lucide-react';

export const AboutView: React.FC = () => {
  return (
    <div className="p-6 space-y-6 max-w-4xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <Info className="w-5 h-5 text-cyan-400" />
          About Windows Repair & Diagnostic Tool
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Official Windows system diagnostic and automated repair utility powered by standard Windows deployment tools.
        </p>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center text-white shadow-xl shadow-cyan-500/20 border border-cyan-400/30 shrink-0">
            <Wrench className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-100">Windows Repair & Diagnostic Tool</h3>
            <p className="text-xs text-cyan-400 font-mono mt-0.5">Version 2.5 • Windows Diagnostic & Repair</p>
            <p className="text-xs text-slate-400 mt-1">Built with React, Express, and native Windows command/API integrations.</p>
          </div>
        </div>

        <div className="border-t border-slate-800 pt-4 space-y-3">
          <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Core Security & Safety Principles</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-300">
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <strong>Zero User Data Deletion</strong>
                <p className="text-[11px] text-slate-400 mt-0.5">Never modifies Documents, Downloads, Desktop, or personal user files.</p>
              </div>
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <strong>Sanitized Whitelisting</strong>
                <p className="text-[11px] text-slate-400 mt-0.5">All process invocations undergo strict argument validation to prevent command injection.</p>
              </div>
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <strong>Official Windows Engines</strong>
                <p className="text-[11px] text-slate-400 mt-0.5">Utilizes certified SFC, DISM, CHKDSK, and Netsh system components.</p>
              </div>
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-start gap-2.5">
              <FileText className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <strong>Audit Logging Engine</strong>
                <p className="text-[11px] text-slate-400 mt-0.5">Every command exit code and output stream is captured into timestamped log files.</p>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-800 pt-4 text-xs text-slate-400 leading-relaxed">
          <strong>Compatibility Notice:</strong> Fully supported on Microsoft Windows 10, Windows 11, Windows Server 2019, and Windows Server 2022 (x64, x86, ARM64).
        </div>
      </div>
    </div>
  );
};
