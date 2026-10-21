export type SystemStatusState = 'Healthy' | 'Warning' | 'Critical' | 'Scanning' | 'Repairing';

export interface DiskInfo {
  driveLetter: string;
  totalSpace: string;
  freeSpace: string;
  usagePercent: number;
  status: string;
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

export interface LargeStorageFile {
  path: string;
  sizeBytes: number;
  createdAt: string;
  lastModified: string;
}

export interface StorageFolderUsage {
  path: string;
  sizeBytes: number;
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
  eventType: 'created' | 'modified' | 'deleted' | 'renamed' | 'space_change' | 'monitor_warning';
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
  files: LargeStorageFile[];
  folders: StorageFolderUsage[];
  recentFiles: LargeStorageFile[];
  recycleBinItems: StorageRecycleItem[];
  recycleBinCount: number;
  recycleBinTruncated: boolean;
  recycleBinKnownBytes: number;
  monitor: StorageMonitorStatus;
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
  osVersion: string;
  buildNumber: string;
  architecture: string;
  processor: string;
  totalRam: string;
  availableRam: string;
  ramUsagePercent: number;
  diskInfo: DiskInfo;
  isAdmin: boolean;
  internetStatus: 'Connected' | 'Limited' | 'Offline';
  lastScan: string;
  systemHealth: SystemStatusState;
  defenderStatus: DefenderStatus;
}

export interface WindowsServiceItem {
  id: string;
  name: string;
  displayName: string;
  status: 'Running' | 'Stopped';
  startupType: 'Automatic' | 'Manual' | 'Disabled';
  description: string;
  isCritical: boolean;
}

export interface StartupItem {
  id: string;
  name: string;
  publisher: string;
  command: string;
  location: string;
  status: 'Enabled' | 'Disabled';
  impact: 'High' | 'Medium' | 'Low' | 'Not measured';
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
  category: 'System' | 'DISM' | 'Disk' | 'Network' | 'Diagnostics' | 'Services';
  requiresAdmin: boolean;
}

export interface AutoRepairStep {
  id: string;
  stepNumber: number;
  title: string;
  description: string;
  command?: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  logOutput?: string;
  issuesFound?: number;
  issuesFixed?: number;
}

export interface RepairReportData {
  computerName: string;
  windowsVersion: string;
  buildNumber: string;
  architecture: string;
  isAdmin: boolean;
  sfcStatus: string;
  dismStatus: string;
  diskStatus: string;
  networkStatus: string;
  problemsFound: string | number;
  problemsRepaired: string | number;
  problemsRemaining: string | number;
  recommendation: string;
  timestamp: string;
}

export type NavigationTab = 
  | 'dashboard'
  | 'scan'
  | 'dism'
  | 'disk'
  | 'network'
  | 'sharing'
  | 'services'
  | 'startup'
  | 'security'
  | 'activation'
  | 'autorepair'
  | 'console'
  | 'logs'
  | 'builder'
  | 'settings'
  | 'about';

export type ActivationState = 'activated' | 'expiring' | 'not_activated' | 'mixed' | 'unknown' | 'unavailable';

export interface ActivationDetails {
  available: boolean;
  status: ActivationState;
  message: string;
  output: string;
}

export interface ActivationStatus {
  windows: ActivationDetails;
  office: ActivationDetails;
}

export type SharingServiceState = 'Running' | 'Stopped' | 'NotInstalled' | 'Unknown';

export interface NetworkSharingService {
  name: string;
  displayName: string;
  status: SharingServiceState;
  startupType: 'Automatic' | 'Manual' | 'Disabled' | 'Unknown';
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
  firewallProfiles: {
    domain: string;
    private: string;
    public: string;
  };
  services: NetworkSharingService[];
}

export interface NetworkSharingActionResult {
  success: boolean;
  message: string;
  results: Array<{ type: string; name: string; status: string; details: string }>;
}
