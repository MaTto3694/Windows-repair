import React, { useEffect, useState } from "react";
import { LanguageProvider, useI18n } from "./i18n";
import {
  elevateToAdministrator,
  fetchLogFiles,
  fetchSettings,
  fetchSystemInfo,
  updateSettings,
} from "./services/api";
import { NavigationTab, SystemInfo } from "./types";
import { ActivationView } from "./components/ActivationView";
import { AdminModal } from "./components/AdminModal";
import { BackupView } from "./components/BackupView";
import { DashboardView } from "./components/DashboardView";
import { DriversView } from "./components/DriversView";
import { HardwareView } from "./components/HardwareView";
import { LaptopCheckView } from "./components/LaptopCheckView";
import { LogsReportsView } from "./components/LogsReportsView";
import { Navbar } from "./components/Navbar";
import { NetworkHubView } from "./components/NetworkHubView";
import { OsRepairHubView } from "./components/OsRepairHubView";
import { SettingsView } from "./components/SettingsView";
import { StorageCleanupView } from "./components/StorageCleanupView";
import { TopNavigation } from "./components/TopNavigation";

const AppShell: React.FC = () => {
  const { lang, setLang } = useI18n();
  const [activeTab, setActiveTab] = useState<NavigationTab>("dashboard");
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [logsCount, setLogsCount] = useState<number>(0);
  const [refreshing, setRefreshing] = useState(false);

  const loadSystemData = async () => {
    setRefreshing(true);
    try {
      const [info, logsList] = await Promise.all([
        fetchSystemInfo(),
        fetchLogFiles(),
      ]);
      setSystemInfo(info);
      setLogsCount(logsList.length);
    } catch {
      // handled gracefully
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadSystemData();
    void fetchSettings()
      .then((s) => {
        if (s.language === "ar" || s.language === "en") setLang(s.language);
      })
      .catch(() => {});
  }, []);

  const handleToggleLanguage = () => {
    const next = lang === "ar" ? "en" : "ar";
    setLang(next);
    void updateSettings({ language: next }).catch(() => {});
  };

  const handleConfirmAdminElevation = async () => {
    try {
      setIsAdminModalOpen(false);
      await elevateToAdministrator();
    } catch (error) {
      setIsAdminModalOpen(false);
      window.alert(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-950 font-sans text-slate-100 selection:bg-cyan-500 selection:text-slate-950">
      <Navbar
        systemInfo={systemInfo}
        onRestartAdmin={() => setIsAdminModalOpen(true)}
        onTriggerQuickRepair={() => setActiveTab("repair")}
        onRefreshSystem={() => void loadSystemData()}
        onToggleLanguage={handleToggleLanguage}
        refreshing={refreshing}
      />

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <TopNavigation activeTab={activeTab} onSelectTab={setActiveTab} logsCount={logsCount} />

        <main className="min-h-0 flex-1 overflow-y-auto bg-slate-950 text-slate-100">
          {activeTab === "dashboard" && <DashboardView systemInfo={systemInfo} onNavigate={setActiveTab} />}
          {activeTab === "repair" && <OsRepairHubView systemInfo={systemInfo} />}
          {activeTab === "hardware" && <HardwareView />}
          {activeTab === "laptop" && <LaptopCheckView />}
          {activeTab === "storage" && <StorageCleanupView />}
          {activeTab === "network" && <NetworkHubView />}
          {activeTab === "drivers" && <DriversView />}
          {activeTab === "activation" && <ActivationView />}
          {activeTab === "backup" && <BackupView />}
          {activeTab === "reports" && <LogsReportsView onRefreshLogsCount={setLogsCount} />}
          {activeTab === "settings" && <SettingsView />}
        </main>
      </div>

      <AdminModal
        isOpen={isAdminModalOpen}
        onClose={() => setIsAdminModalOpen(false)}
        onElevate={() => void handleConfirmAdminElevation()}
      />
    </div>
  );
};

export default function App() {
  return (
    <LanguageProvider>
      <AppShell />
    </LanguageProvider>
  );
}
