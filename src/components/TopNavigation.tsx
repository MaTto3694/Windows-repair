import React from "react";
import {
  Archive,
  Cpu,
  FileText,
  HardDrive,
  KeyRound,
  Laptop,
  LayoutDashboard,
  Network,
  Settings,
  Sliders,
  Wrench,
} from "lucide-react";
import { useI18n } from "../i18n";
import { NavigationTab } from "../types";

interface TopNavigationProps {
  activeTab: NavigationTab;
  onSelectTab: (tab: NavigationTab) => void;
  logsCount: number;
}

export const TopNavigation: React.FC<TopNavigationProps> = ({ activeTab, onSelectTab, logsCount }) => {
  const { t } = useI18n();

  const items: Array<{ id: NavigationTab; labelAr: string; labelEn: string; icon: React.FC<{ className?: string }> }> = [
    { id: "dashboard", labelAr: "الرئيسية", labelEn: "Overview", icon: LayoutDashboard },
    { id: "repair", labelAr: "إصلاح النظام", labelEn: "OS Repair", icon: Wrench },
    { id: "hardware", labelAr: "المكونات والحرارة", labelEn: "Hardware & Stress", icon: Cpu },
    { id: "laptop", labelAr: "فحص اللاب المستعمل", labelEn: "Laptop Check", icon: Laptop },
    { id: "storage", labelAr: "المساحة والتنظيف", labelEn: "Storage & Cleanup", icon: HardDrive },
    { id: "network", labelAr: "الشبكة والشير", labelEn: "Network & Sharing", icon: Network },
    { id: "drivers", labelAr: "التعريفات", labelEn: "Drivers", icon: Sliders },
    { id: "activation", labelAr: "التفعيل", labelEn: "Activation", icon: KeyRound },
    { id: "backup", labelAr: "النسخ الاحتياطي", labelEn: "Backup", icon: Archive },
    { id: "reports", labelAr: "التقارير والسجلات", labelEn: "Reports & Logs", icon: FileText },
    { id: "settings", labelAr: "الإعدادات", labelEn: "Settings", icon: Settings },
  ];

  return (
    <nav aria-label="Main navigation" className="shrink-0 border-b border-slate-800 bg-slate-900/95">
      <div className="overflow-x-auto">
        <div className="mx-auto flex min-w-max items-center gap-1 px-3 py-1.5 sm:px-6">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={[
                  "inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-all",
                  isActive
                    ? "bg-cyan-500/15 text-cyan-300 ring-1 ring-inset ring-cyan-500/35"
                    : "text-slate-400 hover:bg-slate-800 hover:text-slate-100",
                ].join(" ")}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t(item.labelAr, item.labelEn)}</span>
                {item.id === "reports" && logsCount > 0 && (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                    {logsCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
};
