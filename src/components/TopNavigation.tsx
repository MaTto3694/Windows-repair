import React from 'react';
import {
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
  icon: React.FC<{ className?: string }>;
};

type NavGroup = {
  id: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  defaultTab: NavigationTab;
  items: NavItem[];
};

const groups: NavGroup[] = [
  {
    id: 'home',
    label: 'Home',
    icon: LayoutDashboard,
    defaultTab: 'dashboard',
    items: [{ id: 'dashboard', label: 'Overview', icon: LayoutDashboard }],
  },
  {
    id: 'repair',
    label: 'Repair',
    icon: Wrench,
    defaultTab: 'scan',
    items: [
      { id: 'scan', label: 'Quick & System Scan', icon: Search },
      { id: 'autorepair', label: 'Auto Repair', icon: Zap },
      { id: 'dism', label: 'Windows Repair', icon: Wrench },
      { id: 'disk', label: 'Disk Check', icon: HardDrive },
    ],
  },
  {
    id: 'network',
    label: 'Network',
    icon: Network,
    defaultTab: 'network',
    items: [
      { id: 'network', label: 'Network Repair', icon: Network },
      { id: 'sharing', label: 'File Sharing', icon: Share2 },
    ],
  },
  {
    id: 'security',
    label: 'Security',
    icon: ShieldCheck,
    defaultTab: 'security',
    items: [
      { id: 'security', label: 'Defender Security', icon: ShieldCheck },
      { id: 'activation', label: 'Windows & Office', icon: KeyRound },
    ],
  },
  {
    id: 'tools',
    label: 'Technician Tools',
    icon: SlidersHorizontal,
    defaultTab: 'services',
    items: [
      { id: 'services', label: 'Windows Services', icon: Cpu },
      { id: 'startup', label: 'Startup Programs', icon: Layers },
      { id: 'console', label: 'Command Console', icon: Terminal },
      { id: 'builder', label: 'EXE Builder', icon: PackageCheck },
    ],
  },
  {
    id: 'reports',
    label: 'Reports & Settings',
    icon: ClipboardList,
    defaultTab: 'logs',
    items: [
      { id: 'logs', label: 'Logs & Reports', icon: FileText },
      { id: 'settings', label: 'Settings', icon: Settings },
      { id: 'about', label: 'About', icon: Info },
    ],
  },
];

export const TopNavigation: React.FC<TopNavigationProps> = ({
  activeTab,
  onSelectTab,
  logsCount,
}) => {
  const activeGroup = groups.find(group => group.items.some(item => item.id === activeTab)) || groups[0];

  return (
    <nav aria-label="Main navigation" className="shrink-0 border-b border-slate-800 bg-slate-900">
      <div className="overflow-x-auto">
        <div className="mx-auto flex min-w-max items-center gap-1 px-3 sm:px-6">
          {groups.map(group => {
            const Icon = group.icon;
            const isActive = activeGroup.id === group.id;
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => onSelectTab(group.defaultTab)}
                aria-current={isActive ? 'page' : undefined}
                className={[
                  'relative inline-flex min-h-12 items-center gap-2 border-b-2 px-3 sm:px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500',
                  isActive
                    ? 'border-blue-500 text-blue-300'
                    : 'border-transparent text-slate-400 hover:border-slate-600 hover:text-slate-100',
                ].join(' ')}
              >
                <Icon className="h-4 w-4" />
                <span>{group.label}</span>
                {group.id === 'reports' && logsCount > 0 && (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-200">
                    {logsCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {activeGroup.items.length > 1 && (
        <div className="overflow-x-auto border-t border-slate-800/80 bg-slate-950/70">
          <div className="mx-auto flex w-max min-w-full items-center gap-1 px-3 py-2 sm:px-6">
            {activeGroup.items.map(item => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={[
                    'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                    isActive
                      ? 'bg-blue-500/15 text-blue-300 ring-1 ring-inset ring-blue-500/30'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100',
                  ].join(' ')}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </nav>
  );
};
