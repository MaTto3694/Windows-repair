import {
  ActivationStatus,
  AppSettings,
  BackupOverview,
  BatteryHealthInfo,
  CleanupPreviewData,
  CleanupRunResult,
  DefenderStatus,
  DiagnosticReportState,
  DriverUpdateItem,
  FileIntegrityItem,
  HardwareInfo,
  InstalledDriver,
  LogFileEntry,
  NetworkDiagnostics,
  NetworkSharingActionResult,
  NetworkSharingStatus,
  ProblemDevice,
  StorageActivityEntry,
  StorageDrive,
  StorageMonitorStatus,
  StorageScanResult,
  StressTestStatus,
  SystemInfo,
  WindowsIntegrityLogDetails,
  WindowsServiceItem,
} from "../types";

async function jsonFetch(url: string, options?: RequestInit) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.message || "HTTP " + res.status);
  return data;
}

// --- Settings ---
export async function fetchSettings(): Promise<AppSettings> {
  const json = await jsonFetch("/api/settings");
  return json.data as AppSettings;
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const json = await jsonFetch("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  return json.data as AppSettings;
}

// --- System Core ---
export async function fetchSystemInfo(): Promise<SystemInfo> {
  const json = await jsonFetch("/api/system/info");
  if (!json.success) throw new Error(json.error || "Failed to load system info");
  return json.data;
}

export async function elevateToAdministrator() {
  return jsonFetch("/api/system/elevate", { method: "POST" });
}

export async function restartWindows() {
  return jsonFetch("/api/system/restart", { method: "POST" });
}

// --- Streaming Command Execution & OS Repair ---
export function subscribeOperationStream(
  operationId: string,
  onEvent: (evt: { type: string; data?: string; exitCode?: number; cancelled?: boolean }) => void
): () => void {
  const es = new EventSource("/api/execute/stream/" + encodeURIComponent(operationId));
  es.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data);
      onEvent(parsed);
      if (parsed.type === "done") es.close();
    } catch {
      // ignore malformed chunk
    }
  };
  es.onerror = () => {
    es.close();
  };
  return () => es.close();
}

export async function executeWhitelistedCommand(
  command: string,
  options?: { customSource?: string; operationId?: string; confirmSchedule?: boolean }
) {
  try {
    const res = await fetch("/api/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        command,
        customSource: options?.customSource,
        operationId: options?.operationId,
        confirmSchedule: options?.confirmSchedule,
      }),
    });
    const json = await res.json().catch(() => ({}));
    const exitCode = typeof json.exitCode === "number" ? json.exitCode : res.ok ? 0 : 1;
    const errorText = json.error || json.message || "HTTP " + res.status;
    return {
      success: res.ok && json.success !== false && exitCode === 0,
      cancelled: Boolean(json.cancelled),
      stdout: json.stdout || "",
      stderr: json.stderr || (!res.ok ? errorText : ""),
      exitCode,
      error: !res.ok || exitCode !== 0 ? errorText : undefined,
    };
  } catch (err) {
    return { success: false, cancelled: false, stdout: "", stderr: String(err), exitCode: 1, error: String(err) };
  }
}

export async function cancelWhitelistedCommand(operationId: string): Promise<{ success: boolean; stopped: boolean; message?: string }> {
  const json = await jsonFetch("/api/execute/cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operationId }),
  });
  return { success: Boolean(json.success), stopped: Boolean(json.stopped), message: json.message };
}

export async function fetchIntegrityLogDetails(since?: string): Promise<WindowsIntegrityLogDetails> {
  const query = since ? "?since=" + encodeURIComponent(since) : "";
  const json = await jsonFetch("/api/system/integrity/details" + query);
  return json.data as WindowsIntegrityLogDetails;
}

export async function recordIntegritySummary(payload: {
  mode: "scan" | "repair" | "auto";
  outcome: string;
  sfcStatus: string;
  dismStatus: string;
  repairedFiles: FileIntegrityItem[];
  unrepairedFiles: FileIntegrityItem[];
  summary: string;
}): Promise<void> {
  await jsonFetch("/api/system/integrity/record", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

export async function fetchServices(): Promise<WindowsServiceItem[]> {
  const json = await jsonFetch("/api/services");
  return json.services || [];
}

export async function serviceAction(name: string, action: "Start" | "Stop" | "Restart"): Promise<WindowsServiceItem> {
  await jsonFetch("/api/services/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, action }),
  });
  const services = await fetchServices();
  const found = services.find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (!found) throw new Error("Service state could not be refreshed");
  return found;
}

export async function fetchDefenderStatus(): Promise<DefenderStatus> {
  const json = await jsonFetch("/api/security/defender");
  return json.data;
}

export async function runDefenderQuickScan(operationId?: string) {
  const res = await fetch("/api/security/quick-scan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operationId }),
  });
  const json = await res.json().catch(() => ({}));
  return {
    success: res.ok && json.success !== false,
    stdout: json.stdout || "",
    stderr: json.stderr || json.error || "",
    exitCode: typeof json.exitCode === "number" ? json.exitCode : res.ok ? 0 : 1,
  };
}

// --- Hardware & Stress Test ---
export async function fetchHardwareInfo(): Promise<HardwareInfo> {
  const json = await jsonFetch("/api/hardware/info");
  return json.data as HardwareInfo;
}

export async function fetchStressStatus(): Promise<StressTestStatus> {
  const json = await jsonFetch("/api/hardware/stress/status");
  return json.data as StressTestStatus;
}

export async function startStressTest(config: {
  mode: "cpu" | "ram" | "both";
  threads: number;
  durationSec: number;
  thermalCutoffC: number;
  ramMB?: number;
}): Promise<StressTestStatus> {
  const json = await jsonFetch("/api/hardware/stress/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
  return json.data as StressTestStatus;
}

export async function stopStressTest(): Promise<StressTestStatus> {
  const json = await jsonFetch("/api/hardware/stress/stop", { method: "POST" });
  return json.data as StressTestStatus;
}

export async function launchMemoryDiagnostic(): Promise<void> {
  await jsonFetch("/api/hardware/memory-diagnostic", { method: "POST" });
}

// --- Storage & Safe Cleanup ---
export async function fetchStorageDrives(): Promise<StorageDrive[]> {
  const json = await jsonFetch("/api/storage/drives");
  return Array.isArray(json.data?.drives) ? (json.data.drives as StorageDrive[]) : [];
}

export async function scanLargestFiles(driveLetter: string): Promise<StorageScanResult> {
  const json = await jsonFetch("/api/storage/largest-files", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ driveLetter }),
  });
  return json.data as StorageScanResult;
}

export async function fetchCleanupPreview(): Promise<CleanupPreviewData> {
  const json = await jsonFetch("/api/storage/cleanup/preview");
  return json.data as CleanupPreviewData;
}

export async function runSafeCleanup(targets: string[]): Promise<CleanupRunResult> {
  const json = await jsonFetch("/api/storage/cleanup/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ targets }),
  });
  return json.data as CleanupRunResult;
}

export async function toggleHibernation(enable: boolean): Promise<{ enabled: boolean }> {
  const json = await jsonFetch("/api/storage/hibernation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enable }),
  });
  return { enabled: Boolean(json.enabled) };
}

export async function fetchStorageMonitorStatus(): Promise<StorageMonitorStatus[]> {
  const json = await jsonFetch("/api/storage/monitor/status");
  return Array.isArray(json.data?.monitors) ? json.data.monitors : [];
}

export async function startStorageMonitor(driveLetter: string): Promise<void> {
  await jsonFetch("/api/storage/monitor/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ driveLetter }),
  });
}

export async function stopStorageMonitor(driveLetter: string): Promise<void> {
  await jsonFetch("/api/storage/monitor/stop", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ driveLetter }),
  });
}

export async function fetchStorageActivity(driveLetter: string, limit = 150): Promise<StorageActivityEntry[]> {
  const query = "?driveLetter=" + encodeURIComponent(driveLetter) + "&limit=" + encodeURIComponent(String(limit));
  const json = await jsonFetch("/api/storage/activity" + query);
  return Array.isArray(json.data?.events) ? json.data.events : [];
}

// --- Network & Sharing ---
export async function fetchNetworkDiagnostics(): Promise<NetworkDiagnostics> {
  const json = await jsonFetch("/api/network/diagnostics");
  return json.data as NetworkDiagnostics;
}

export async function runNetworkRepair(mode: "quick" | "full", disableProxy = false) {
  return jsonFetch("/api/network/repair", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode, disableProxy }),
  }) as Promise<{
    success: boolean;
    rebootRecommended: boolean;
    steps: Array<{ step: string; command: string; success: boolean; output: string }>;
    diagnostics: NetworkDiagnostics;
  }>;
}

export async function fetchNetworkSharingStatus(): Promise<NetworkSharingStatus> {
  const json = await jsonFetch("/api/network/sharing/status");
  return json.data as NetworkSharingStatus;
}

export async function enableNetworkSharing(
  confirmedTrustedNetwork: boolean,
  switchPublicToPrivate = false
): Promise<NetworkSharingActionResult> {
  return jsonFetch("/api/network/sharing/enable", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmedTrustedNetwork, switchPublicToPrivate }),
  });
}

// --- Drivers ---
export async function fetchDriversList(): Promise<{ problemDevices: ProblemDevice[]; drivers: InstalledDriver[] }> {
  const json = await jsonFetch("/api/drivers/list");
  return json.data;
}

export async function checkDriverUpdates(): Promise<DriverUpdateItem[]> {
  const json = await jsonFetch("/api/drivers/updates/check", { method: "POST" });
  return json.data?.updates || [];
}

export async function installDriverUpdates(updateIds: string[]) {
  return jsonFetch("/api/drivers/updates/install", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ updateIds }),
  }) as Promise<{ success: boolean; installedCount: number; rebootRequired: boolean; message: string }>;
}

export async function backupDrivers(destination: string) {
  return jsonFetch("/api/drivers/backup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ destination }),
  }) as Promise<{ success: boolean; destination: string; output: string }>;
}

// --- Activation ---
export async function fetchActivationStatus(): Promise<ActivationStatus> {
  const json = await jsonFetch("/api/activation/status");
  return json.data as ActivationStatus;
}

export async function activateWindows() {
  return jsonFetch("/api/activation/windows/activate", { method: "POST" }) as Promise<{
    success: boolean;
    message: string;
    output: string;
  }>;
}

export async function installWindowsKey(productKey: string) {
  return jsonFetch("/api/activation/windows/key", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productKey }),
  }) as Promise<{ success: boolean; message: string; output: string }>;
}

export async function activateOffice() {
  return jsonFetch("/api/activation/office/activate", { method: "POST" }) as Promise<{
    success: boolean;
    message: string;
    output: string;
  }>;
}

export async function installOfficeKey(productKey: string) {
  return jsonFetch("/api/activation/office/key", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productKey }),
  }) as Promise<{ success: boolean; message: string; output: string }>;
}

// --- Backup ---
export async function fetchBackupOverview(): Promise<BackupOverview> {
  const json = await jsonFetch("/api/backup/overview");
  return json.data as BackupOverview;
}

export async function createRestorePoint(description?: string) {
  return jsonFetch("/api/system/restore-point", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ description }),
  });
}

export async function runFilesBackup(sources: string[], destination: string, operationId?: string) {
  return jsonFetch("/api/backup/files/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sources, destination, operationId }),
  }) as Promise<{
    success: boolean;
    destination: string;
    results: Array<{ source: string; target: string; success: boolean; exitCode: number; output: string }>;
  }>;
}

export async function exportWifiProfiles(destination: string) {
  return jsonFetch("/api/backup/wifi", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ destination }),
  }) as Promise<{ success: boolean; destination: string; output: string }>;
}

// --- Logs & Real Aggregated Reports ---
export async function fetchLogFiles(): Promise<LogFileEntry[]> {
  try {
    const json = await jsonFetch("/api/logs");
    return json.success && Array.isArray(json.logs) ? json.logs : [];
  } catch {
    return [];
  }
}

export async function createLogEntry(payload: {
  operation: string;
  command: string;
  exitCode: number;
  output: string;
  errorOutput: string;
  result: string;
}): Promise<void> {
  await jsonFetch("/api/logs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

export async function fetchDiagnosticReportState(): Promise<DiagnosticReportState> {
  const json = await jsonFetch("/api/report/state");
  return json.data as DiagnosticReportState;
}

export async function downloadReport(
  format: "txt" | "json" | "html",
  language: "ar" | "en",
  reportData?: Partial<DiagnosticReportState>
): Promise<void> {
  const res = await fetch("/api/report/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format, language, reportData }),
  });
  if (!res.ok) throw new Error("Report export failed");
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "TrustKey_Repair_Report_" + new Date().toISOString().split("T")[0] + "." + format;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

// --- Used Laptop Inspector ---
export async function fetchBatteryHealth(): Promise<BatteryHealthInfo> {
  const json = await jsonFetch("/api/laptop/battery");
  return json.data as BatteryHealthInfo;
}

export async function downloadWindowsBatteryReport(): Promise<void> {
  const res = await fetch("/api/laptop/battery/report", { method: "POST" });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Could not generate Windows battery report");
  }
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "Windows_Battery_Report.html";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export async function saveLaptopInspection(payload: {
  batteryHealthPercent: number | null;
  batteryCycles: number | null;
  screenStatus: string;
  keyboardStatus: string;
  keyboardTestedCount: number;
  audioStatus: string;
  cameraStatus: string;
  touchpadStatus: string;
  diskSummary: string;
  notes: string;
}): Promise<void> {
  await jsonFetch("/api/laptop/inspection/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}
