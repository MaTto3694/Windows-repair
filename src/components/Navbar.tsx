import React from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Wrench,
  RefreshCw,
  Zap,
  Sun,
  Moon,
  ChevronRight,
} from 'lucide-react';
import { SystemInfo, SystemStatusState } from '../types';

interface NavbarProps {
  systemInfo: SystemInfo | null;
  onRestartAdmin: () => void;
  onTriggerAutoRepair: () => void;
  isScanning: boolean;
  isLightTheme: boolean;
  onToggleTheme: () => void;
  accentColor: 'blue' | 'red' | 'black';
  onAccentChange: (color: 'blue' | 'red' | 'black') => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  systemInfo,
  onRestartAdmin,
  onTriggerAutoRepair,
  isScanning,
  isLightTheme,
  onToggleTheme,
  accentColor,
  onAccentChange
}) => {
  const statusStyles: Record<SystemStatusState, string> = {
    Healthy: 'border-emerald-400/20 bg-emerald-400/8 text-emerald-300',
    Warning: 'border-amber-400/20 bg-amber-400/8 text-amber-300',
    Critical: 'border-rose-400/20 bg-rose-400/8 text-rose-300',
    Scanning: 'border-blue-400/20 bg-blue-400/8 text-blue-300',
    Repairing: 'border-violet-400/20 bg-violet-400/8 text-violet-300',
  };

  const statusLabel: Record<SystemStatusState, string> = {
    Healthy: 'System ready',
    Warning: 'Attention needed',
    Critical: 'Critical status',
    Scanning: 'Scanning system',
    Repairing: 'Repair in progress',
  };

  const status = systemInfo?.systemHealth;
  const StatusIcon = status === 'Healthy' ? ShieldCheck : status === 'Scanning' ? RefreshCw : status === 'Repairing' ? Wrench : ShieldAlert;

  return (
    <header className="app-topbar relative z-20 flex min-h-[72px] shrink-0 items-center justify-between gap-3 border-b border-slate-800/80 bg-[#0b101a]/95 px-4 sm:px-6 xl:px-8">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-600">
          <span>Trust Key</span>
          <ChevronRight className="h-3 w-3" />
          <span className="text-slate-400">Repair workspace</span>
        </div>
        <div className="mt-1 flex items-center gap-3">
          <h1 className="truncate text-[15px] font-bold tracking-tight text-slate-100 sm:text-base">
            System maintenance
          </h1>
          {status && (
            <span className={'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold ' + statusStyles[status]}>
              <StatusIcon className={'h-3.5 w-3.5 ' + ((status === 'Scanning' || status === 'Repairing') ? 'animate-spin' : '')} />
              <span className="hidden sm:inline">{statusLabel[status]}</span>
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isLightTheme ? 'Switch to dark theme' : 'Switch to light theme'}
          title={isLightTheme ? 'Switch to dark theme' : 'Switch to light theme'}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/70 px-3 text-[11px] font-semibold text-slate-300 transition hover:border-blue-400/40 hover:text-blue-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          {isLightTheme ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          <span className="hidden sm:inline">{isLightTheme ? 'Dark' : 'Light'} mode</span>
        </button>

        <div className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/50 px-2 py-1.5 sm:flex" role="group" aria-label="Accent color">
          {([
            { id: 'blue' as const, label: 'Blue', color: '#2563eb' },
            { id: 'red' as const, label: 'Red', color: '#b4232c' },
            { id: 'black' as const, label: 'Graphite', color: '#374151' },
          ]).map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => onAccentChange(option.id)}
              aria-label={option.label + ' accent'}
              aria-pressed={accentColor === option.id}
              title={option.label + ' accent'}
              className={'h-5 w-5 rounded-full border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ' + (accentColor === option.id ? 'border-white scale-110' : 'border-transparent opacity-75 hover:opacity-100')}
              style={{ backgroundColor: option.color }}
            />
          ))}
        </div>
        {systemInfo && (
          systemInfo.isAdmin ? (
            <div className="hidden items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 md:flex">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <div>
                <div className="text-[10px] font-semibold text-slate-200">Administrator</div>
                <div className="text-[9px] text-slate-500">Elevated permissions</div>
              </div>
            </div>
          ) : (
            <button
              onClick={onRestartAdmin}
              className="hidden items-center gap-1.5 rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-400/10 sm:inline-flex"
            >
              <ShieldAlert className="h-4 w-4" />
              Run as admin
            </button>
          )
        )}

        <button
          onClick={onTriggerAutoRepair}
          disabled={isScanning}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-3.5 text-[11px] font-bold text-white shadow-lg shadow-blue-950/30 transition hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 sm:text-xs"
        >
          <Zap className="h-4 w-4 fill-current" />
          <span className="hidden sm:inline">Start Auto Repair</span>
          <span className="sm:hidden">Auto Repair</span>
        </button>
      </div>
    </header>
  );
};
