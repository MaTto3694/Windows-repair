import React from 'react';
import { 
  LayoutDashboard, 
  Search, 
  Wrench, 
  HardDrive, 
  Wifi, 
  Share2,
  Cpu, 
  Zap, 
  ShieldCheck, 
  Terminal, 
  FileText, 
  PackageCheck, 
  Settings, 
  Info,
  Layers,
  KeyRound
} from 'lucide-react';
import { NavigationTab } from '../types';

interface SidebarProps {
  activeTab: NavigationTab;
  onSelectTab: (tab: NavigationTab) => void;
  logsCount: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  logsCount
}) => {
  const menuItems: { id: NavigationTab; label: string; icon: React.FC<{ className?: string }>; badge?: string }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'scan', label: 'Quick & System Scan', icon: Search },
    { id: 'dism', label: 'DISM & Store Repair', icon: Wrench },
    { id: 'disk', label: 'Disk Check (CHKDSK)', icon: HardDrive },
    { id: 'network', label: 'Network Repair', icon: Wifi },
    { id: 'sharing', label: 'Network Sharing', icon: Share2 },
    { id: 'services', label: 'Windows Services', icon: Cpu },
    { id: 'startup', label: 'Startup Programs', icon: Layers },
    { id: 'security', label: 'Defender Security', icon: ShieldCheck },
    { id: 'activation', label: 'Windows & Office Activation', icon: KeyRound },
    { id: 'autorepair', label: '🚀 AUTO REPAIR Wizard', icon: Zap, badge: 'HOT' },
    { id: 'console', label: 'Command Console', icon: Terminal },
    { id: 'logs', label: 'Logs & Reports', icon: FileText, badge: logsCount > 0 ? `${logsCount}` : undefined },
    { id: 'builder', label: 'Standalone EXE Builder', icon: PackageCheck },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'about', label: 'About', icon: Info },
  ];

  return (
    <aside className="w-64 bg-slate-900 border-r border-slate-800 flex flex-col justify-between shrink-0 h-[calc(100vh-4rem)]">
      <div className="p-3 space-y-1 overflow-y-auto">
        <div className="px-3 py-2 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
          Main Navigation
        </div>

        {menuItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all ${
                isActive
                  ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 font-semibold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon className={`w-4 h-4 ${isActive ? 'text-cyan-400' : 'text-slate-500'}`} />
                <span>{item.label}</span>
              </div>
              {item.badge && (
                <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                  item.badge === 'HOT' 
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : 'bg-slate-800 text-slate-300 border border-slate-700'
                }`}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Footer Branding */}
      <div className="p-4 border-t border-slate-800 bg-slate-950/40">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></div>
          <span>System Engine Active</span>
        </div>
        <p className="text-[10px] text-slate-500 mt-1">
          Microsoft Certified System Utilities
        </p>
      </div>
    </aside>
  );
};
