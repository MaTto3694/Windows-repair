import React from 'react';
import {
  Activity,
  LayoutDashboard,
  Wrench,
  Network,
  ShieldCheck,
  SlidersHorizontal,
  ClipboardList,
  Search,
  Zap,
  HardDrive,
  Share2,
  Cpu,
  Layers,
  Terminal,
  PackageCheck,
  FileText,
  Settings,
  Info,
  KeyRound,
} from 'lucide-react';
import { NavigationTab } from '../types';

interface TopNavigationProps {
  activeTab: NavigationTab;
  onSelectTab: (tab: NavigationTab) => void;
  logsCount: number;
}

type NavItem = {
  id: NavigationTab;
  label: string;
  icon: React.FC<React.SVGProps<SVGSVGElement>>;
};

type NavGroup = {
  id: string;
  label: string;
  items: NavItem[];
};

const groups: NavGroup[] = [
  {
    id: 'home',
    label: 'WORKSPACE',
    items: [{ id: 'dashboard', label: 'Overview', icon: LayoutDashboard }],
  },
  {
    id: 'repair',
    label: 'DIAGNOSTICS & REPAIR',
    items: [
      { id: 'scan', label: 'System Scan', icon: Search },
      { id: 'autorepair', label: 'Auto Repair', icon: Zap },
      { id: 'dism', label: 'Windows Repair', icon: Wrench },
      { id: 'disk', label: 'Storage & Disk', icon: HardDrive },
    ],
  },
  {
    id: 'network',
    label: 'CONNECTIVITY',
    items: [
      { id: 'network', label: 'Network Tools', icon: Network },
      { id: 'sharing', label: 'File Sharing', icon: Share2 },
    ],
  },
  {
    id: 'security',
    label: 'PROTECTION',
    items: [
      { id: 'security', label: 'Defender Status', icon: ShieldCheck },
      { id: 'activation', label: 'Windows & Office', icon: KeyRound },
    ],
  },
  {
    id: 'tools',
    label: 'ADVANCED TOOLS',
    items: [
      { id: 'services', label: 'Windows Services', icon: Cpu },
      { id: 'startup', label: 'Startup Apps', icon: Layers },
      { id: 'console', label: 'Command Console', icon: Terminal },
      { id: 'builder', label: 'EXE Builder', icon: PackageCheck },
    ],
  },
  {
    id: 'reports',
    label: 'SYSTEM',
    items: [
      { id: 'logs', label: 'Reports & Logs', icon: FileText },
      { id: 'settings', label: 'Preferences', icon: Settings },
      { id: 'about', label: 'About', icon: Info },
    ],
  },
];

export const TopNavigation: React.FC<TopNavigationProps> = ({
  activeTab,
  onSelectTab,
  logsCount,
}) => {
  return (
    <aside className="app-sidebar flex h-full w-[250px] shrink-0 flex-col border-r border-slate-800/80 bg-[#0b101a] max-md:w-[68px]">
      <div className="flex h-[76px] shrink-0 items-center gap-3 border-b border-slate-800/80 px-5 max-md:justify-center max-md:px-0">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-950/60">
          <Wrench className="h-5 w-5" strokeWidth={2.3} />
        </div>
        <div className="min-w-0 max-md:hidden">
          <div className="truncate text-[13px] font-extrabold tracking-wide text-white">TRUST KEY</div>
          <div className="mt-0.5 text-[10px] font-medium tracking-[0.16em] text-slate-500">REPAIR CENTER</div>
        </div>
      </div>

      <div className="border-b border-slate-800/70 px-4 py-3 max-md:hidden">
        <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
          <Activity className="h-3.5 w-3.5 text-blue-400" />
          <span className="text-[11px] font-medium text-slate-400">Local workstation</span>
          <span className="ml-auto h-1.5 w-1.5 rounded-full bg-emerald-400" />
        </div>
      </div>

      <nav aria-label="Main navigation" className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 max-md:px-2">
        {groups.map((group) => (
          <div key={group.id} className="mb-5 last:mb-0">
            <div className="mb-2 px-3 text-[9px] font-bold tracking-[0.18em] text-slate-600 max-md:hidden">
              {group.label}
            </div>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    title={item.label}
                    className={[
                      'group relative flex min-h-[39px] w-full items-center gap-3 rounded-lg px-3 text-left text-[12px] font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 max-md:justify-center max-md:px-0',
                      isActive
                        ? 'bg-blue-500/12 text-blue-200 ring-1 ring-inset ring-blue-400/20'
                        : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100',
                    ].join(' ')}
                  >
                    {isActive && <span className="absolute bottom-2 left-0 top-2 w-[2px] rounded-r bg-blue-400 max-md:hidden" />}
                    <Icon className={['h-[17px] w-[17px] shrink-0', isActive ? 'text-blue-300' : 'text-slate-500 group-hover:text-slate-300'].join(' ')} strokeWidth={1.9} />
                    <span className="min-w-0 flex-1 truncate max-md:hidden">{item.label}</span>
                    {item.id === 'logs' && logsCount > 0 && (
                      <span className="min-w-5 rounded-md bg-slate-800 px-1.5 py-0.5 text-center text-[9px] font-semibold text-slate-400 max-md:hidden">
                        {logsCount > 99 ? '99+' : logsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-slate-800/80 p-4 max-md:hidden">
        <div className="rounded-xl border border-slate-800 bg-gradient-to-br from-slate-900 to-slate-950 p-3">
          <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-300">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Local-first tools
          </div>
          <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
            Diagnostics run on this PC. Review repair actions before applying them.
          </p>
        </div>
        <div className="mt-3 flex items-center justify-between text-[9px] text-slate-600">
          <span>TRUST KEY TECHNOLOGY</span>
          <span>v1.0</span>
        </div>
      </div>
    </aside>
  );
};
