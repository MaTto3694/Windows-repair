export type SystemStatusState = "Healthy" | "Warning" | "Critical" | "Scanning" | "Repairing";

export type NavigationTab =
  | "dashboard"
  | "repair"
  | "hardware"
  | "laptop"
  | "storage"
  | "network"
  | "drivers"
  | "activation"
  | "backup"
  | "reports"
  | "settings";

export interface AppSettings {
  language: "ar" | "en";
  commandTimeoutSec: number;
  thermalCutoffC: number;
  requireConfirmation: boolean;
  logRetentionDays: number;
  autoCreateRestorePoint: boolean;
}

export interface DiskInfo {
  driveLetter: string;
  totalSpace: string;
  freeSpace: string;
  usagePercent: number;
  status: string;
}

export interface DefenderStatus {
  realTimeProtection: boolean;
  antivirusEnabled: boolean;
  signatureVersion: string;
  lastUpdate: string;
  lastScanResult?: string;
}

export interface SystemInfo {
  platform: string;
  isWindows: boolean;
  windowsGeneration?: "win7" | "win8" | "win10" | "win11" | "non-windows";
  computerName?: string;
  osVersion: string;
  buildNumber: string;
  architecture: string;
  processor: string;
  totalRam: string;
  availableRam: string;
  ramUsagePercent: number;
  diskInfo: DiskInfo;
  isAdmin: boolean;
  internetStatus: "Connected" | "Limited" | "Offline";
  lastScan: string;
  systemHealth: SystemStatusState;
  defenderStatus: DefenderStatus;
}

export interface FileIntegrityItem {
  file: string;
  status: "repaired" | "unrepaired" | "detected";
  rawLine: string;
}

export interface WindowsIntegrityLogDetails {
  windowsGeneration?: string;
  cbs: { path: string; available: boolean; entries: string[] };
  dism: { path: string; available: boolean; entries: string[] };
  fileIssues: string[];
  repairedFiles: FileIntegrityItem[];
  unrepairedFiles: FileIntegrityItem[];
  detectedFiles: FileIntegrityItem[];
}

export interface WindowsServiceItem {
  id: string;
  name: string;
  displayName: string;
  status: "Running" | "Stopped";
  startupType: "Automatic" | "Manual" | "Disabled";
  description: string;
  isCritical: boolean;
}

export interface RamModuleInfo {
  slot: string;
  capacityGB: number;
  speedMHz: number | null;
  manufacturer: string;
  partNumber: string;
}

export interface DiskHealthInfo {
  index: number;
  model: string;
  interfaceType: string;
  mediaType: string;
  sizeGB: number;
  status: string;
  predictFailure: boolean;
  tempC: number | null;
  wearPercent: number | null;
  readErrors: number | null;
  reallocatedSectors: number | null;
  powerOnHours: number | null;
  healthStatus: "Healthy" | "Warning" | "Critical";
}

export interface HardwareInfo {
  isWindows: boolean;
  isAdmin: boolean;
  sensorSource: "LibreHardwareMonitor" | "WMI" | "Unavailable";
  sensorNote: string;
  requiresAdminForSensors?: boolean;
  cpu: {
    name: string;
    physicalCores: number;
    logicalProcessors: number;
    baseClockMHz: number;
    currentClockMHz: number;
    loadPercent: number;
    tempC: number | null;
    coreTemps: number[];
  };
  ram: {
    totalGB: number;
    usedGB: number;
    freeGB: number;
    usagePercent: number;
    modules: RamModuleInfo[];
    memoryErrorsCount: number;
  };
  disks: DiskHealthInfo[];
  gpu: { name: string; tempC: number | null };
  motherboard: string;
  fans: Array<{ name: string; rpm: number }>;
}

export interface StressSample {
  elapsedSec: number;
  cpuLoadPercent: number;
  cpuTempC: number | null;
  cpuClockMHz: number | null;
  ramUsagePercent: number;
}

export interface StressTestStatus {
  running: boolean;
  mode: "cpu" | "ram" | "both";
  threads: number;
  ramMB: number;
  durationSec: number;
  thermalCutoffC: number;
  startedAt: string | null;
  endedAt: string | null;
  elapsedSec: number;
  peakTempC: number | null;
  currentTempC: number | null;
  peakCpuLoad: number;
  minClockMHz: number | null;
  maxClockMHz: number | null;
  throttlingDetected: boolean;
  stoppedReason: "completed" | "user_stopped" | "thermal_cutoff" | "error" | null;
  verdict: "running" | "pass" | "warning_hot" | "throttling" | "thermal_cutoff" | "stopped" | null;
  samples: StressSample[];
  sensorSource: string;
}

export interface StorageDrive {
  driveLetter: string;
  label: string;
  fileSystem: string;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  usagePercent: number;
}

export interface SpaceCategoryItem {
  id: string;
  path: string;
  sizeBytes: number;
  safety: "safe" | "review" | "system";
  cleanable: boolean;
  explanationKey: string;
}

export interface LargeStorageFile {
  path: string;
  sizeBytes: number;
  createdAt: string;
  lastModified: string;
  explanationKey?: string;
  safety?: "safe" | "review" | "system";
}

export interface StorageFolderUsage {
  path: string;
  sizeBytes: number;
  explanationKey?: string;
  safety?: "safe" | "review" | "system";
}

export interface StorageRecycleItem {
  path: string;
  name: string;
  sizeBytes: number;
  deletedAt: string;
}

export interface StorageActivityEntry {
  id: string;
  timestamp: string;
  driveLetter: string;
  eventType: "created" | "modified" | "deleted" | "renamed" | "space_change" | "monitor_warning";
  path: string;
  sizeBytes?: number;
  previousSizeBytes?: number;
  deltaBytes?: number;
  message?: string;
}

export interface StorageMonitorStatus {
  driveLetter: string;
  running: boolean;
  startedAt?: string;
  lastSpaceCheck?: string;
  freeBytes?: number;
  totalBytes?: number;
}

export interface StorageScanResult {
  driveLetter: string;
  scannedDirectories: number;
  scannedFiles: number;
  durationSeconds: number;
  truncated: boolean;
  categories: SpaceCategoryItem[];
  files: LargeStorageFile[];
  folders: StorageFolderUsage[];
  recentFiles: LargeStorageFile[];
  recycleBinItems: StorageRecycleItem[];
  recycleBinCount: number;
  recycleBinTruncated: boolean;
  recycleBinKnownBytes: number;
  monitor: StorageMonitorStatus;
}

export interface CleanupPreviewData {
  isAdmin: boolean;
  items: Array<{
    id: string;
    path: string;
    requiresAdmin: boolean;
    supported?: boolean;
    sizeBytes: number;
  }>;
  hibernation: {
    enabled: boolean;
    sizeBytes: number;
    path: string;
  };
}

export interface CleanupRunResult {
  totalFreedBytes: number;
  results: Array<{
    id: string;
    status: "ok" | "skipped" | "error";
    freedBytes: number;
    deletedFiles: number;
    skippedFiles: number;
    message?: string;
  }>;
}

export interface NetworkDiagnostics {
  isWindows: boolean;
  isAdmin: boolean;
  internetStatus: "Connected" | "Limited" | "Offline";
  dnsWorking: boolean;
  adapters: string[];
  ipv4Address: string;
  gateway: string;
  dnsServers: string[];
  dhcpEnabled: boolean;
  proxyEnabled: boolean;
  proxyServer: string;
  diagnosisCode: string;
}

export type SharingServiceState = "Running" | "Stopped" | "NotInstalled" | "Unknown";

export interface NetworkSharingService {
  name: string;
  displayName: string;
  status: SharingServiceState;
  startupType: "Automatic" | "Manual" | "Disabled" | "Unknown";
}

export interface NetworkSharingStatus {
  available: boolean;
  computerName: string;
  windowsVersion: string;
  architecture: string;
  isAdmin: boolean;
  ipv4Addresses: string[];
  gateways: string[];
  networkCategory: string;
  firewallProfiles: { domain: string; private: string; public: string };
  services: NetworkSharingService[];
  shares?: Array<{ name: string; path: string; description: string }>;
}

export interface NetworkSharingActionResult {
  success: boolean;
  message: string;
  results: Array<{ type: string; name: string; status: string; details: string }>;
}

export interface ProblemDevice {
  name: string;
  deviceId: string;
  errorCode: number;
  manufacturer: string;
  pnpClass: string;
}

export interface InstalledDriver {
  deviceName: string;
  deviceClass: string;
  provider: string;
  version: string;
  date: string;
  isSigned: boolean;
  infName: string;
}

export interface DriverUpdateItem {
  id: string;
  title: string;
  driverClass: string;
  driverManufacturer: string;
  driverModel: string;
  driverVerDate: string;
  sizeBytes: number;
}

export type ActivationState = "activated" | "expiring" | "not_activated" | "mixed" | "unknown" | "unavailable";

export interface ActivationDetails {
  available: boolean;
  status: ActivationState;
  productName?: string;
  licenseChannel?: string;
  partialKey?: string;
  graceDaysRemaining?: number | null;
  message: string;
  output: string;
}

export interface ActivationStatus {
  windows: ActivationDetails;
  office: ActivationDetails;
}

export interface RestorePointItem {
  sequenceNumber: number;
  description: string;
  creationTime: string;
  type: string;
}

export interface BackupOverview {
  isWindows: boolean;
  isAdmin: boolean;
  restorePoints: RestorePointItem[];
  userFolders: Array<{ id: string; name: string; path: string }>;
}

export interface LogFileEntry {
  filename: string;
  size: number;
  modifiedAt: string;
  content: string;
}

export interface WhitelistedCommand {
  id: string;
  command: string;
  description: string;
  category: "System" | "DISM" | "Disk" | "Network" | "Diagnostics";
  requiresAdmin: boolean;
}

export interface DiagnosticReportState {
  updatedAt: string;
  computerName: string;
  windowsVersion: string;
  buildNumber: string;
  architecture: string;
  isAdmin: boolean;
  osRepair?: {
    timestamp: string;
    mode: "scan" | "repair" | "auto";
    outcome: string;
    sfcStatus: string;
    dismStatus: string;
    repairedFiles: FileIntegrityItem[];
    unrepairedFiles: FileIntegrityItem[];
    summary: string;
  };
  diskCheck?: { timestamp: string; status: string; details: string };
  hardware?: {
    timestamp: string;
    cpuName: string;
    ramSummary: string;
    maxCpuTempC?: number | null;
    diskHealthSummary: string;
    stressTestVerdict?: string;
  };
  storage?: {
    timestamp: string;
    driveLetter: string;
    freeBytes: number;
    totalBytes: number;
    topSpaceHogs: Array<{ label: string; path: string; sizeBytes: number }>;
    lastCleanedBytes?: number;
  };
  network?: {
    timestamp: string;
    internetStatus: string;
    ipv4: string;
    gateway: string;
    dns: string;
    diagnosis: string;
  };
  sharing?: { timestamp: string; status: string; networkCategory: string };
  drivers?: { timestamp: string; totalDrivers: number; problemDevices: number; availableUpdates?: number };
  activation?: { timestamp: string; windowsStatus: string; officeStatus: string };
  backup?: { timestamp: string; lastAction: string; destination?: string };
  laptopInspection?: {
    timestamp: string;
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
  };
}

export interface BatteryHealthInfo {
  present: boolean;
  name: string;
  manufacturer: string;
  chemistry: string;
  chargePercent: number | null;
  status: string;
  isCharging: boolean;
  powerOnline: boolean;
  designCapacityMWh: number | null;
  fullChargeCapacityMWh: number | null;
  healthPercent: number | null;
  wearPercent: number | null;
  cycleCount: number | null;
  voltageMv: number | null;
  verdict: "excellent" | "good" | "fair" | "poor" | "no_battery" | "unknown";
  note?: string;
}
