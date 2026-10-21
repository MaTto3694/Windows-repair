import React, { useState, useEffect } from 'react';
import { NavigationTab, SystemInfo } from './types';
import { fetchSystemInfo, fetchLogFiles, elevateToAdministrator } from './services/api';
import { Navbar } from './components/Navbar';
import { TopNavigation } from './components/TopNavigation';
import { AdminModal } from './components/AdminModal';
import { DashboardView } from './components/DashboardView';
import { SystemScanView } from './components/SystemScanView';
import { SystemRepairView } from './components/SystemRepairView';
import { DiskCheckView } from './components/DiskCheckView';
import { NetworkRepairView } from './components/NetworkRepairView';
import { ServicesView } from './components/ServicesView';
import { StartupView } from './components/StartupView';
import { SecurityView } from './components/SecurityView';
import { AutoRepairView } from './components/AutoRepairView';
import { ConsoleView } from './components/ConsoleView';
import { LogsReportsView } from './components/LogsReportsView';
import { StandalonePackageView } from './components/StandalonePackageView';
import { SettingsView } from './components/SettingsView';
import { AboutView } from './components/AboutView';
import { ActivationView } from './components/ActivationView';
import { NetworkSharingView } from './components/NetworkSharingView';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavigationTab>('dashboard');
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [logsCount, setLogsCount] = useState<number>(0);
  const [isLightTheme, setIsLightTheme] = useState<boolean>(() => {
    try { return window.localStorage.getItem('trustkey-theme') === 'light'; } catch { return false; }
  });
  const [accentColor, setAccentColor] = useState<'blue' | 'red' | 'black'>(() => {
    try {
      const saved = window.localStorage.getItem('trustkey-accent');
      return saved === 'red' || saved === 'black' ? saved : 'blue';
    } catch { return 'blue'; }
  });

  useEffect(() => {
    try { window.localStorage.setItem('trustkey-theme', isLightTheme ? 'light' : 'dark'); } catch { /* Theme still works for this session. */ }
  }, [isLightTheme]);

  useEffect(() => {
    try { window.localStorage.setItem('trustkey-accent', accentColor); } catch { /* Accent still works for this session. */ }
  }, [accentColor]);

  useEffect(() => {
    let mounted = true;
    const initData = async () => {
      try {
        const info = await fetchSystemInfo();
        if (!mounted) return;
        setSystemInfo(info);
        const logsList = await fetchLogFiles();
        if (mounted) setLogsCount(logsList.length);
      } catch (error) {
        console.error('Could not load initial system data:', error);
      }
    };
    void initData();
    return () => { mounted = false; };
  }, []);

  const handleConfirmAdminElevation = async () => {
    try {
      setIsAdminModalOpen(false);
      await elevateToAdministrator();
      window.setTimeout(() => window.location.reload(), 2500);
    } catch (error) {
      setIsAdminModalOpen(false);
      window.alert(error instanceof Error ? error.message : String(error));
    }
  };

  const isBusy = systemInfo?.systemHealth === 'Scanning' || systemInfo?.systemHealth === 'Repairing';

  return (
    <div className={"app-shell flex h-screen w-full overflow-hidden bg-[#080c14] font-sans text-slate-100 selection:bg-blue-500/30 selection:text-white " + (isLightTheme ? "theme-light" : "theme-dark") + " accent-" + accentColor}>
      <TopNavigation
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        logsCount={logsCount}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Navbar
          systemInfo={systemInfo}
          onRestartAdmin={() => setIsAdminModalOpen(true)}
          onTriggerAutoRepair={() => setActiveTab('autorepair')}
          isScanning={isBusy}
          isLightTheme={isLightTheme}
          onToggleTheme={() => setIsLightTheme((value) => !value)}
          accentColor={accentColor}
          onAccentChange={setAccentColor}
        />

        <main className="app-content min-h-0 flex-1 overflow-y-auto">
          <div className={"mx-auto min-h-full w-full max-w-[1600px] " + (activeTab === "dashboard" ? "p-3 sm:p-5 xl:p-7" : "")}>
            {activeTab === 'dashboard' && (
              <DashboardView
                systemInfo={systemInfo}
                onNavigate={setActiveTab}
                onRunQuickScan={() => setActiveTab('scan')}
              />
            )}

            {activeTab === 'scan' && <SystemScanView />}
            {activeTab === 'dism' && <SystemRepairView />}
            {activeTab === 'disk' && <DiskCheckView />}
            {activeTab === 'network' && <NetworkRepairView />}
            {activeTab === 'sharing' && <NetworkSharingView />}
            {activeTab === 'services' && <ServicesView />}
            {activeTab === 'startup' && <StartupView />}

            {activeTab === 'security' && (
              <SecurityView
                defenderStatus={systemInfo?.defenderStatus || {
                  realTimeProtection: false,
                  antivirusEnabled: false,
                  signatureVersion: 'Unavailable',
                  lastUpdate: 'Unavailable'
                }}
              />
            )}

            {activeTab === 'activation' && <ActivationView />}
            {activeTab === 'autorepair' && <AutoRepairView systemInfo={systemInfo} />}
            {activeTab === 'console' && <ConsoleView />}
            {activeTab === 'logs' && <LogsReportsView onRefreshLogsCount={setLogsCount} />}
            {activeTab === 'builder' && <StandalonePackageView />}
            {activeTab === 'settings' && <SettingsView />}
            {activeTab === 'about' && <AboutView />}
          </div>
        </main>
      </div>

      <AdminModal
        isOpen={isAdminModalOpen}
        onClose={() => setIsAdminModalOpen(false)}
        onElevate={handleConfirmAdminElevation}
      />
    </div>
  );
}
