import React from 'react';
import { 
  ShieldAlert, 
  ShieldCheck, 
  Wrench, 
  Activity, 
  Terminal, 
  RefreshCw,
  Zap,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock
} from 'lucide-react';
import { SystemInfo, SystemStatusState } from '../types';

interface NavbarProps {
  systemInfo: SystemInfo | null;
  onRestartAdmin: () => void;
  onTriggerAutoRepair: () => void;
  isScanning: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  systemInfo,
  onRestartAdmin,
  onTriggerAutoRepair,
  isScanning
}) => {
  const renderStatusBadge = (status: SystemStatusState) => {
    switch (status) {
      case 'Healthy':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            🟢 Healthy
          </span>
        );
      case 'Warning':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
            🟡 Warning
          </span>
        );
      case 'Critical':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
            <span className="w-2 h-2 rounded-full bg-rose-400"></span>
            🔴 Critical
          </span>
        );
      case 'Scanning':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            🔵 Scanning
          </span>
        );
      case 'Repairing':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
            <Wrench className="w-3.5 h-3.5 animate-bounce" />
            ⚙️ Repairing
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <header className="h-16 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 px-6 flex items-center justify-between sticky top-0 z-30">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20 border border-cyan-400/30">
          <Wrench className="w-5 h-5 text-white" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-slate-100 tracking-tight">
              Windows Repair & Diagnostic Tool
            </h1>
            <span className="px-2 py-0.5 text-[10px] font-semibold bg-slate-800 text-cyan-400 rounded-md border border-slate-700">
              v2.5 PRO
            </span>
          </div>
          <p className="text-xs text-slate-400">Official CMD & DISM Repair Engine</p>
        </div>
      </div>

      <div className="flex items-center gap-4">
        {/* System Health Indicator */}
        {systemInfo && renderStatusBadge(systemInfo.systemHealth)}

        {/* Administrator Badge */}
        {systemInfo && (
          systemInfo.isAdmin ? (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-300">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Administrator Privileges</span>
            </div>
          ) : (
            <button
              onClick={onRestartAdmin}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-medium text-rose-300 transition-all"
            >
              <ShieldAlert className="w-4 h-4 text-rose-400 animate-pulse" />
              <span>Restart as Admin</span>
            </button>
          )
        )}

        {/* Auto Repair Fast Trigger */}
        <button
          onClick={onTriggerAutoRepair}
          disabled={isScanning}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-xs shadow-lg shadow-cyan-500/25 border border-cyan-300/30 transition-all transform active:scale-95 disabled:opacity-50"
        >
          <Zap className="w-4 h-4 text-amber-300 fill-amber-300" />
          <span>🚀 AUTO REPAIR</span>
        </button>
      </div>
    </header>
  );
};
