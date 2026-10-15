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

  useEffect(() => {
    const initData = async () => {
      const info = await fetchSystemInfo();
      setSystemInfo(info);

      const logsList = await fetchLogFiles();
      setLogsCount(logsList.length);
    };

    initData();
  }, []);

  const handleRestartAdmin = () => {
    setIsAdminModalOpen(true);
  };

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

  const handleTriggerAutoRepair = () => {
    setActiveTab('autorepair');
  };

  const handleRunQuickScan = () => {
    setActiveTab('scan');
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-950 font-sans text-slate-100 selection:bg-blue-500 selection:text-white">
      {/* Top Header Navbar */}
      <Navbar
        systemInfo={systemInfo}
        onRestartAdmin={handleRestartAdmin}
        onTriggerAutoRepair={handleTriggerAutoRepair}
        isScanning={systemInfo?.systemHealth === 'Scanning' || systemInfo?.systemHealth === 'Repairing'}
      />

      {/* Grouped top navigation keeps every tool available without a permanent sidebar. */}
      <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
        <TopNavigation
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          logsCount={logsCount}
        />

        <main className="flex-1 min-h-0 overflow-y-auto bg-slate-950 text-slate-100 p-2 sm:p-4">
          {activeTab === 'dashboard' && (
            <DashboardView
              systemInfo={systemInfo}
              onNavigate={setActiveTab}
              onRunQuickScan={handleRunQuickScan}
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

          {activeTab === 'autorepair' && (
            <AutoRepairView systemInfo={systemInfo} />
          )}

          {activeTab === 'console' && <ConsoleView />}

          {activeTab === 'logs' && (
            <LogsReportsView onRefreshLogsCount={setLogsCount} />
          )}

          {activeTab === 'builder' && <StandalonePackageView />}

          {activeTab === 'settings' && <SettingsView />}

          {activeTab === 'about' && <AboutView />}
        </main>
      </div>

      {/* Administrator Elevation Modal */}
      <AdminModal
        isOpen={isAdminModalOpen}
        onClose={() => setIsAdminModalOpen(false)}
        onElevate={handleConfirmAdminElevation}
      />
    </div>
  );
}
