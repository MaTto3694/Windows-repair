import React from 'react';
import {
  Monitor,
  Cpu,
  HardDrive,
  ShieldCheck,
  Wifi,
  Activity,
  Search,
  Wrench,
  Zap,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileText,
  RefreshCw,
  ArrowUpRight,
  Network,
  Gauge,
} from 'lucide-react';
import { SystemInfo, NavigationTab } from '../types';

interface DashboardViewProps {
  systemInfo: SystemInfo | null;
  onNavigate: (tab: NavigationTab) => void;
  onRunQuickScan: () => void;
}

const formatMetric = (value: string) => value && value !== 'Unavailable' ? value : 'Not available';

export const DashboardView: React.FC<DashboardViewProps> = ({
  systemInfo,
  onNavigate,
  onRunQuickScan
}) => {
  if (!systemInfo) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 px-5 py-4">
          <RefreshCw className="h-5 w-5 animate-spin text-blue-400" />
          <div>
            <div className="text-sm font-semibold text-slate-200">Connecting to Windows</div>
            <div className="mt-0.5 text-xs text-slate-500">Reading local system metrics…</div>
          </div>
        </div>
      </div>
    );
  }

  const diskPercent = Math.max(0, Math.min(100, systemInfo.diskInfo.usagePercent || 0));
  const diskIsCritical = diskPercent >= 90;
  const diskIsWarning = diskPercent >= 75;
  const ramPercent = Math.max(0, Math.min(100, systemInfo.ramUsagePercent || 0));
  const diskColor = diskIsCritical ? 'bg-rose-400' : diskIsWarning ? 'bg-amber-400' : 'bg-blue-400';
  const diskText = diskIsCritical ? 'text-rose-300' : diskIsWarning ? 'text-amber-300' : 'text-blue-300';
  const defenderActive = systemInfo.defenderStatus.realTimeProtection && systemInfo.defenderStatus.antivirusEnabled;
  const healthLabel = systemInfo.systemHealth === 'Healthy' ? 'Looks good' : systemInfo.systemHealth === 'Critical' ? 'Needs attention' : systemInfo.systemHealth === 'Warning' ? 'Review recommended' : systemInfo.systemHealth;

  const tools = [
    {
      id: 'scan' as NavigationTab,
      title: 'System scan',
      desc: 'Check Windows system files and identify common integrity issues.',
      action: 'Open diagnostics',
      icon: Search,
      tone: 'blue',
      tag: 'DIAGNOSTICS',
    },
    {
      id: 'dism' as NavigationTab,
      title: 'Windows repair',
      desc: 'Inspect the component store and run built-in repair tools.',
      action: 'Open repair tools',
      icon: Wrench,
      tone: 'violet',
      tag: 'SYSTEM',
    },
    {
      id: 'disk' as NavigationTab,
      title: 'Storage analysis',
      desc: 'Find large folders and files, review free space, and track changes.',
      action: 'Analyze storage',
      icon: HardDrive,
      tone: 'cyan',
      tag: 'DISK SPACE',
    },
    {
      id: 'network' as NavigationTab,
      title: 'Network tools',
      desc: 'Run connectivity diagnostics and troubleshoot local networking.',
      action: 'Open network tools',
      icon: Network,
      tone: 'emerald',
      tag: 'CONNECTIVITY',
    },
  ];

  const toneStyles: Record<string, { icon: string; border: string; hover: string }> = {
    blue: { icon: 'bg-blue-500/10 text-blue-300 ring-blue-400/15', border: 'hover:border-blue-400/30', hover: 'group-hover:text-blue-200' },
    violet: { icon: 'bg-violet-500/10 text-violet-300 ring-violet-400/15', border: 'hover:border-violet-400/30', hover: 'group-hover:text-violet-200' },
    cyan: { icon: 'bg-cyan-500/10 text-cyan-300 ring-cyan-400/15', border: 'hover:border-cyan-400/30', hover: 'group-hover:text-cyan-200' },
    emerald: { icon: 'bg-emerald-500/10 text-emerald-300 ring-emerald-400/15', border: 'hover:border-emerald-400/30', hover: 'group-hover:text-emerald-200' },
  };

  return (
    <div className="dashboard-page mx-auto max-w-[1400px] space-y-6">
      <section className="dashboard-hero relative overflow-hidden rounded-2xl border border-slate-800/90 bg-gradient-to-br from-[#111b2c] via-[#101827] to-[#0d1420] p-5 sm:p-7 lg:p-8">
        <div className="pointer-events-none absolute -right-20 -top-32 h-80 w-80 rounded-full bg-blue-500/[0.08] blur-3xl" />
        <div className="pointer-events-none absolute bottom-[-130px] right-[30%] h-56 w-56 rounded-full bg-cyan-400/[0.05] blur-3xl" />
        <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-blue-400/15 bg-blue-400/[0.07] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.15em] text-blue-200">
              <Activity className="h-3.5 w-3.5" />
              Local diagnostics workspace
            </div>
            <h2 className="text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl">
              Keep your PC running <span className="text-blue-300">at its best.</span>
            </h2>
            <p className="mt-3 max-w-xl text-xs leading-6 text-slate-400 sm:text-sm">
              A clear view of system health, storage, and repair tools—all in one place. Run diagnostics first, review the results, and choose what to fix.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                onClick={onRunQuickScan}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-bold text-white shadow-lg shadow-blue-950/30 transition hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <Search className="h-4 w-4" />
                Run system scan
                <ArrowUpRight className="ml-1 h-3.5 w-3.5 opacity-70" />
              </button>
              <button
                onClick={() => onNavigate('autorepair')}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/40 px-4 text-xs font-semibold text-slate-200 transition hover:border-slate-600 hover:bg-slate-800/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <Zap className="h-4 w-4 text-amber-300" />
                Auto Repair
              </button>
            </div>
          </div>

          <div className="relative w-full max-w-[300px] rounded-xl border border-slate-700/70 bg-[#0a111d]/75 p-4 backdrop-blur-sm lg:min-w-[255px]">
            <div className="flex items-center justify-between gap-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">System status</div>
              <span className={'h-2 w-2 rounded-full ' + (systemInfo.systemHealth === 'Healthy' ? 'bg-emerald-400' : systemInfo.systemHealth === 'Critical' ? 'bg-rose-400' : 'bg-amber-400')} />
            </div>
            <div className="mt-3 text-lg font-bold text-white">{healthLabel}</div>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">
              {systemInfo.osVersion || 'Windows'} · Build {systemInfo.buildNumber || '—'}
            </p>
            <div className="mt-4 border-t border-slate-800 pt-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">Protection status</span>
                <span className={defenderActive ? 'font-semibold text-emerald-300' : 'font-semibold text-amber-300'}>
                  {defenderActive ? 'Active' : 'Check status'}
                </span>
              </div>
              <button onClick={() => onNavigate('security')} className="mt-2 text-[11px] font-semibold text-blue-300 hover:text-blue-200">
                Review protection <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-100">System snapshot</h3>
            <p className="mt-1 text-[11px] text-slate-500">Key metrics from this computer</p>
          </div>
          <span className="hidden items-center gap-1.5 text-[10px] text-slate-600 sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Local machine
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="metric-card rounded-xl border border-slate-800 bg-[#0d1420] p-4 transition-colors hover:border-slate-700">
            <div className="flex items-start justify-between gap-3">
              <div className="text-[11px] font-medium text-slate-500">Windows build</div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-500/10 text-blue-300"><Monitor className="h-[17px] w-[17px]" /></div>
            </div>
            <div className="mt-3 text-xl font-bold tracking-tight text-slate-100">{formatMetric(systemInfo.buildNumber)}</div>
            <div className="mt-1 text-[11px] text-slate-500">{formatMetric(systemInfo.architecture)} architecture</div>
          </div>

          <div className="metric-card rounded-xl border border-slate-800 bg-[#0d1420] p-4 transition-colors hover:border-slate-700">
            <div className="flex items-start justify-between gap-3">
              <div className="text-[11px] font-medium text-slate-500">Physical memory</div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-500/10 text-violet-300"><Cpu className="h-[17px] w-[17px]" /></div>
            </div>
            <div className="mt-3 text-xl font-bold tracking-tight text-slate-100">{formatMetric(systemInfo.totalRam)}</div>
            <div className="mt-1 text-[11px] text-slate-500">{formatMetric(systemInfo.availableRam)} available</div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div className="h-full rounded-full bg-violet-400 transition-all duration-500" style={{ width: ramPercent + '%' }} />
            </div>
            <div className="mt-1.5 text-right text-[10px] font-semibold text-violet-300">{ramPercent}% used</div>
          </div>

          <button onClick={() => onNavigate('disk')} className="metric-card group rounded-xl border border-slate-800 bg-[#0d1420] p-4 text-left transition-colors hover:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
            <div className="flex items-start justify-between gap-3">
              <div className="text-[11px] font-medium text-slate-500">System drive · C:</div>
              <div className={'flex h-9 w-9 items-center justify-center rounded-lg ' + (diskIsCritical ? 'bg-rose-500/10 text-rose-300' : diskIsWarning ? 'bg-amber-500/10 text-amber-300' : 'bg-cyan-500/10 text-cyan-300')}><HardDrive className="h-[17px] w-[17px]" /></div>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="text-xl font-bold tracking-tight text-slate-100">{formatMetric(systemInfo.diskInfo.freeSpace)}</span>
              <span className="text-[10px] text-slate-500">free</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">of {formatMetric(systemInfo.diskInfo.totalSpace)}</div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div className={'h-full rounded-full transition-all duration-500 ' + diskColor} style={{ width: diskPercent + '%' }} />
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px]">
              <span className={diskText}>{diskPercent}% used</span>
              <span className="text-slate-600 group-hover:text-slate-400">Analyze →</span>
            </div>
          </button>

          <div className="metric-card rounded-xl border border-slate-800 bg-[#0d1420] p-4 transition-colors hover:border-slate-700">
            <div className="flex items-start justify-between gap-3">
              <div className="text-[11px] font-medium text-slate-500">Connectivity</div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-300"><Wifi className="h-[17px] w-[17px]" /></div>
            </div>
            <div className="mt-3 text-xl font-bold tracking-tight text-slate-100">{systemInfo.internetStatus}</div>
            <div className="mt-1 text-[11px] text-slate-500">Network reachability</div>
            <button onClick={() => onNavigate('network')} className="mt-3 text-[11px] font-semibold text-blue-300 hover:text-blue-200">Troubleshoot network →</button>
          </div>
        </div>
      </section>

      {diskIsCritical && (
        <button onClick={() => onNavigate('disk')} className="flex w-full items-start gap-3 rounded-xl border border-rose-400/20 bg-rose-500/[0.06] p-4 text-left transition hover:bg-rose-500/[0.09]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-300" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold text-rose-200">Low disk space detected</span>
            <span className="mt-1 block text-[11px] leading-5 text-rose-100/60">The system drive is over 90% full. Open Storage Analysis to review large folders and files before removing anything.</span>
          </span>
          <ArrowUpRight className="h-4 w-4 shrink-0 text-rose-300" />
        </button>
      )}

      <section>
        <div className="mb-3">
          <h3 className="text-sm font-bold text-slate-100">Quick access</h3>
          <p className="mt-1 text-[11px] text-slate-500">Jump straight to the tools you need most</p>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {tools.map((tool) => {
            const Icon = tool.icon;
            const tone = toneStyles[tool.tone];
            return (
              <button key={tool.id} onClick={() => onNavigate(tool.id)} className={'quick-tool group flex min-h-[174px] flex-col rounded-xl border border-slate-800 bg-[#0d1420] p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#111a29] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ' + tone.border}>
                <div className="flex w-full items-start justify-between gap-3">
                  <span className={'flex h-10 w-10 items-center justify-center rounded-xl ring-1 ring-inset ' + tone.icon}><Icon className="h-5 w-5" /></span>
                  <ArrowUpRight className="h-4 w-4 text-slate-700 transition-colors group-hover:text-slate-300" />
                </div>
                <span className="mt-4 text-[9px] font-bold tracking-[0.16em] text-slate-600">{tool.tag}</span>
                <span className={'mt-1 text-sm font-bold text-slate-100 transition-colors ' + tone.hover}>{tool.title}</span>
                <span className="mt-1.5 text-[11px] leading-5 text-slate-500">{tool.desc}</span>
                <span className="mt-auto pt-4 text-[10px] font-semibold text-slate-400">{tool.action} <span aria-hidden="true">→</span></span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-xl border border-slate-800 bg-[#0d1420] p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-blue-300" />
            <h3 className="text-xs font-bold text-slate-100">Readiness checks</h3>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">A quick glance at important local indicators</p>
          <div className="mt-4 divide-y divide-slate-800/80">
            <div className="flex items-center justify-between gap-3 py-3 first:pt-0">
              <div className="flex min-w-0 items-center gap-3"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800/70"><ShieldCheck className="h-4 w-4 text-slate-400" /></div><span className="text-[11px] text-slate-300">Administrator access</span></div>
              <span className={'shrink-0 text-[10px] font-semibold ' + (systemInfo.isAdmin ? 'text-emerald-300' : 'text-amber-300')}>{systemInfo.isAdmin ? 'Available' : 'Not elevated'}</span>
            </div>
            <div className="flex items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-center gap-3"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800/70"><ShieldCheck className="h-4 w-4 text-slate-400" /></div><span className="text-[11px] text-slate-300">Real-time protection</span></div>
              <span className={'shrink-0 text-[10px] font-semibold ' + (defenderActive ? 'text-emerald-300' : 'text-amber-300')}>{defenderActive ? 'Reported active' : 'Review status'}</span>
            </div>
            <div className="flex items-center justify-between gap-3 py-3 last:pb-0">
              <div className="flex min-w-0 items-center gap-3"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800/70"><Wifi className="h-4 w-4 text-slate-400" /></div><span className="text-[11px] text-slate-300">Internet reachability</span></div>
              <span className={'shrink-0 text-[10px] font-semibold ' + (systemInfo.internetStatus === 'Connected' ? 'text-emerald-300' : 'text-amber-300')}>{systemInfo.internetStatus}</span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0d1420] p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-slate-400" />
            <h3 className="text-xs font-bold text-slate-100">Recent diagnostics</h3>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Open your saved activity and repair logs</p>
          <div className="mt-4 flex items-start gap-3 rounded-lg border border-slate-800/80 bg-slate-950/50 p-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-800/80 text-slate-300"><FileText className="h-4 w-4" /></div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold text-slate-200">Local system logs</div>
              <div className="mt-1 break-words text-[10px] leading-4 text-slate-500">Last reported scan: {formatMetric(systemInfo.lastScan)}</div>
            </div>
            <button onClick={() => onNavigate('logs')} className="shrink-0 text-[10px] font-semibold text-blue-300 hover:text-blue-200">View logs →</button>
          </div>
          <div className="mt-3 flex items-start gap-2 text-[10px] leading-5 text-slate-600">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500/70" />
            Run a scan before applying repair actions. This dashboard reports detected status; it does not itself repair Windows.
          </div>
        </div>
      </section>
    </div>
  );
};
