import React from 'react';
import { 
  Monitor, 
  Cpu, 
  HardDrive, 
  Shield, 
  Wifi, 
  Activity, 
  Search, 
  Wrench, 
  Zap, 
  Clock, 
  CheckCircle2, 
  AlertTriangle,
  FileCheck,
  RefreshCw
} from 'lucide-react';
import { SystemInfo, NavigationTab } from '../types';

interface DashboardViewProps {
  systemInfo: SystemInfo | null;
  onNavigate: (tab: NavigationTab) => void;
  onRunQuickScan: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  systemInfo,
  onNavigate,
  onRunQuickScan
}) => {
  if (!systemInfo) {
    return (
      <div className="flex items-center justify-center h-full p-8 text-slate-400">
        <RefreshCw className="w-6 h-6 animate-spin text-cyan-400 mr-2" />
        <span>Loading system metrics...</span>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Hero Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 border border-slate-800 p-6 shadow-xl">
        <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 text-xs font-semibold mb-3">
              <Activity className="w-3.5 h-3.5" />
              Windows System Diagnostics & Repair Hub
            </div>
            <h2 className="text-2xl font-black text-slate-100 tracking-tight">
              {systemInfo.osVersion}
            </h2>
            <p className="text-xs text-slate-400 mt-1 max-w-xl leading-relaxed">
              Automated image repair, resource protection verification, component store cleanup, and system log analysis using official Windows Command Line utilities.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={onRunQuickScan}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs transition-all flex items-center gap-2 shadow-sm"
            >
              <Search className="w-4 h-4 text-cyan-400" />
              <span>Run Quick Scan</span>
            </button>

            <button
              onClick={() => onNavigate('autorepair')}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs shadow-lg shadow-cyan-500/20 border border-cyan-300/30 transition-all flex items-center gap-2"
            >
              <Zap className="w-4 h-4 text-amber-300 fill-amber-300" />
              <span>🚀 Run Auto Repair</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Specs Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* OS & Build Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400">Windows Build</span>
            <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Monitor className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg font-bold text-slate-100">{systemInfo.buildNumber}</div>
          <div className="text-xs text-slate-400 mt-1 flex items-center gap-2">
            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
              {systemInfo.architecture}
            </span>
            <span>Architecture</span>
          </div>
        </div>

        {/* RAM Usage Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400">Physical Memory</span>
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
              <Cpu className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg font-bold text-slate-100">{systemInfo.totalRam}</div>
          <div className="mt-2">
            <div className="flex justify-between text-[11px] text-slate-400 mb-1">
              <span>Usage ({systemInfo.ramUsagePercent}%)</span>
              <span>Available: {systemInfo.availableRam}</span>
            </div>
            <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
              <div 
                className="bg-indigo-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${systemInfo.ramUsagePercent}%` }}
              ></div>
            </div>
          </div>
        </div>

        {/* Disk Drive C: Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400">System Drive (C:)</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <HardDrive className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg font-bold text-slate-100">
            {systemInfo.diskInfo.freeSpace} Free
          </div>
          <div className="mt-2">
            <div className="flex justify-between text-[11px] text-slate-400 mb-1">
              <span>Total: {systemInfo.diskInfo.totalSpace}</span>
              <span className="text-emerald-400 font-medium">{systemInfo.diskInfo.status}</span>
            </div>
            <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
              <div 
                className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${systemInfo.diskInfo.usagePercent}%` }}
              ></div>
            </div>
          </div>
        </div>

        {/* Privileges & Connectivity */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400">Security & Network</span>
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Shield className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Administrator:</span>
              <span className={`font-semibold ${systemInfo.isAdmin ? 'text-emerald-400' : 'text-rose-400'}`}>
                {systemInfo.isAdmin ? '🟢 Elevated' : '🔴 Standard User'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Internet Connection:</span>
              <span className={`font-semibold flex items-center gap-1 ${systemInfo.internetStatus === 'Connected' ? 'text-emerald-400' : systemInfo.internetStatus === 'Limited' ? 'text-amber-400' : 'text-rose-400'}`}>
                <Wifi className="w-3 h-3" />
                {systemInfo.internetStatus}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Launch Operations Grid */}
      <div>
        <h3 className="text-sm font-bold text-slate-200 mb-3 flex items-center gap-2">
          <Wrench className="w-4 h-4 text-cyan-400" />
          Primary Diagnostic & Repair Modules
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Quick Scan Card */}
          <div 
            onClick={() => onNavigate('scan')}
            className="bg-slate-900 hover:bg-slate-800/80 border border-slate-800 hover:border-cyan-500/40 rounded-2xl p-5 cursor-pointer transition-all group"
          >
            <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 mb-3 group-hover:scale-110 transition-transform">
              <Search className="w-5 h-5" />
            </div>
            <h4 className="text-sm font-bold text-slate-100 mb-1 group-hover:text-cyan-300">
              System File Checker (SFC)
            </h4>
            <p className="text-xs text-slate-400 leading-relaxed mb-4">
              Execute <code className="text-cyan-400 bg-slate-950 px-1 py-0.5 rounded">sfc /verifyonly</code> and <code className="text-cyan-400 bg-slate-950 px-1 py-0.5 rounded">sfc /scannow</code> to verify system DLLs and repair protected file integrity.
            </p>
            <div className="text-xs font-semibold text-cyan-400 flex items-center gap-1">
              <span>Launch SFC Scanner →</span>
            </div>
          </div>

          {/* DISM Repair Card */}
          <div 
            onClick={() => onNavigate('dism')}
            className="bg-slate-900 hover:bg-slate-800/80 border border-slate-800 hover:border-blue-500/40 rounded-2xl p-5 cursor-pointer transition-all group"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 mb-3 group-hover:scale-110 transition-transform">
              <Wrench className="w-5 h-5" />
            </div>
            <h4 className="text-sm font-bold text-slate-100 mb-1 group-hover:text-blue-300">
              DISM Image & Component Store
            </h4>
            <p className="text-xs text-slate-400 leading-relaxed mb-4">
              Run <code className="text-blue-400 bg-slate-950 px-1 py-0.5 rounded">CheckHealth</code>, <code className="text-blue-400 bg-slate-950 px-1 py-0.5 rounded">ScanHealth</code>, and <code className="text-blue-400 bg-slate-950 px-1 py-0.5 rounded">RestoreHealth</code> to fix corrupted WinSxS store images.
            </p>
            <div className="text-xs font-semibold text-blue-400 flex items-center gap-1">
              <span>Open DISM Repair →</span>
            </div>
          </div>

          {/* Disk Check Card */}
          <div 
            onClick={() => onNavigate('disk')}
            className="bg-slate-900 hover:bg-slate-800/80 border border-slate-800 hover:border-emerald-500/40 rounded-2xl p-5 cursor-pointer transition-all group"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-3 group-hover:scale-110 transition-transform">
              <HardDrive className="w-5 h-5" />
            </div>
            <h4 className="text-sm font-bold text-slate-100 mb-1 group-hover:text-emerald-300">
              Disk Check (CHKDSK)
            </h4>
            <p className="text-xs text-slate-400 leading-relaxed mb-4">
              Perform online file system analysis <code className="text-emerald-400 bg-slate-950 px-1 py-0.5 rounded">chkdsk C: /scan</code> and safely schedule boot sector repair.
            </p>
            <div className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
              <span>Open Disk Diagnostics →</span>
            </div>
          </div>
        </div>
      </div>

      {/* System Status Summary Footer */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-3">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-500" />
          <span>Last Scan Execution: <strong className="text-slate-200">{systemInfo.lastScan}</strong></span>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-slate-500">Protection Engine: <strong className={systemInfo.defenderStatus.realTimeProtection && systemInfo.defenderStatus.antivirusEnabled ? 'text-emerald-400' : 'text-amber-400'}>{systemInfo.defenderStatus.realTimeProtection && systemInfo.defenderStatus.antivirusEnabled ? 'Microsoft Defender Active' : 'Defender status unavailable or inactive'}</strong></span>
          <button 
            onClick={() => onNavigate('logs')}
            className="text-cyan-400 hover:underline font-semibold"
          >
            View System Logs
          </button>
        </div>
      </div>
    </div>
  );
};
