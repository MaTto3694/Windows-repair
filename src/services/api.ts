import { SystemInfo, LogFileEntry, RepairReportData, WindowsServiceItem, StartupItem, DefenderStatus, ActivationStatus, NetworkSharingStatus, NetworkSharingActionResult, StorageDrive, StorageScanResult, StorageActivityEntry, StorageMonitorStatus } from '../types';

async function jsonFetch(url: string, options?: RequestInit) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.message || ('HTTP ' + res.status));
  return data;
}


export async function fetchStorageDrives(): Promise<StorageDrive[]> {
  const json = await jsonFetch('/api/storage/drives');
  if (!json.success) throw new Error(json.error || 'Failed to read local drive space');
  return Array.isArray(json.data?.drives) ? json.data.drives as StorageDrive[] : [];
}

export async function scanLargestFiles(driveLetter: string): Promise<StorageScanResult> {
  const json = await jsonFetch('/api/storage/largest-files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ driveLetter })
  });
  if (!json.success) throw new Error(json.error || 'Failed to scan large files');
  return json.data as StorageScanResult;
}

export async function fetchStorageMonitorStatus(): Promise<StorageMonitorStatus[]> {
  const json = await jsonFetch('/api/storage/monitor/status');
  if (!json.success) throw new Error(json.error || 'Failed to read storage monitor status');
  return Array.isArray(json.data?.monitors) ? json.data.monitors as StorageMonitorStatus[] : [];
}

export async function startStorageMonitor(driveLetter: string): Promise<void> {
  const json = await jsonFetch('/api/storage/monitor/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ driveLetter })
  });
  if (!json.success) throw new Error(json.error || 'Could not start storage monitoring');
}

export async function stopStorageMonitor(driveLetter: string): Promise<void> {
  const json = await jsonFetch('/api/storage/monitor/stop', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ driveLetter })
  });
  if (!json.success) throw new Error(json.error || 'Could not stop storage monitoring');
}

export async function fetchStorageActivity(driveLetter: string, limit = 150): Promise<StorageActivityEntry[]> {
  const query = '?driveLetter=' + encodeURIComponent(driveLetter) + '&limit=' + encodeURIComponent(String(limit));
  const json = await jsonFetch('/api/storage/activity' + query);
  if (!json.success) throw new Error(json.error || 'Failed to read storage activity');
  return Array.isArray(json.data?.events) ? json.data.events as StorageActivityEntry[] : [];
}

export async function fetchSystemInfo(): Promise<SystemInfo> {
  const json = await jsonFetch('/api/system/info');
  if (!json.success) throw new Error(json.error || 'Failed to load system info');
  return json.data;
}

export async function executeWhitelistedCommand(command: string, customSource?: string, operationId?: string) {
  try {
    const res = await fetch('/api/execute', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command, customSource, operationId })
    });
    // Preserve actual process output and exit codes, including failed repair attempts.
    const json = await res.json().catch(() => ({}));
    const exitCode = typeof json.exitCode === 'number' ? json.exitCode : (res.ok ? 0 : 1);
    const errorText = json.error || json.message || ('HTTP ' + res.status);
    return {
      success: res.ok && json.success !== false && exitCode === 0,
      stdout: json.stdout || '',
      stderr: json.stderr || (!res.ok ? errorText : ''),
      exitCode,
      error: !res.ok || exitCode !== 0 ? errorText : undefined
    };
  } catch (err) {
    return { success: false, stdout: '', stderr: String(err), exitCode: 1, error: String(err) };
  }
}

export async function cancelWhitelistedCommand(operationId: string): Promise<{ success: boolean; stopped: boolean; message?: string }> {
  const json = await jsonFetch('/api/execute/cancel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ operationId })
  });
  return {
    success: Boolean(json.success),
    stopped: Boolean(json.stopped),
    message: typeof json.message === 'string' ? json.message : undefined
  };
}

export interface WindowsIntegrityLogDetails {
  cbs: { path: string; available: boolean; entries: string[] };
  dism: { path: string; available: boolean; entries: string[] };
  fileIssues: string[];
}

export async function fetchIntegrityLogDetails(since?: string): Promise<WindowsIntegrityLogDetails> {
  const query = since ? '?since=' + encodeURIComponent(since) : '';
  const json = await jsonFetch('/api/system/integrity/details' + query);
  if (!json.success) throw new Error(json.error || 'Failed to read Windows integrity logs');
  return json.data as WindowsIntegrityLogDetails;
}

export async function fetchLogFiles(): Promise<LogFileEntry[]> {
  try { const json = await jsonFetch('/api/logs'); return json.success && Array.isArray(json.logs) ? json.logs : []; }
  catch { return []; }
}

export async function createLogEntry(payload: { operation:string; command:string; exitCode:number; output:string; errorOutput:string; result:string; }): Promise<void> {
  try { await jsonFetch('/api/logs', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) }); }
  catch (err) { console.error('Failed to create log entry:', err); }
}

export async function fetchServices(): Promise<WindowsServiceItem[]> {
  const json = await jsonFetch('/api/services');
  if (!json.success) throw new Error(json.error || 'Failed to load services');
  return json.services || [];
}

export async function serviceAction(name: string, action: 'Start'|'Stop'|'Restart'): Promise<WindowsServiceItem> {
  const json = await jsonFetch('/api/services/action', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({name,action})
  });
  if (!json.success) throw new Error(json.error || 'Service action failed');
  const services = await fetchServices();
  const found = services.find(s => s.name === name);
  if (!found) throw new Error('Service state could not be refreshed');
  return found;
}

export async function fetchStartupItems(): Promise<StartupItem[]> {
  const json = await jsonFetch('/api/startup');
  if (!json.success) throw new Error(json.error || 'Failed to load startup items');
  return json.items || [];
}

export async function fetchDefenderStatus(): Promise<DefenderStatus> {
  const json = await jsonFetch('/api/security/defender');
  if (!json.success) throw new Error(json.error || 'Failed to load Defender status');
  return json.data;
}

export async function runDefenderQuickScan() {
  return jsonFetch('/api/security/quick-scan', { method:'POST' });
}

export async function createRestorePoint() {
  return jsonFetch('/api/system/restore-point', { method:'POST' });
}

export async function restartWindows() {
  return jsonFetch('/api/system/restart', { method:'POST' });
}

export async function downloadReport(format: 'txt'|'json'|'html', reportData: RepairReportData): Promise<void> {
  const res = await fetch('/api/report/export', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({format,reportData})
  });
  if (!res.ok) throw new Error('Report export failed');
  const blob = await res.blob(), url = window.URL.createObjectURL(blob), a = document.createElement('a');
  a.href=url; a.download='Windows_Repair_Report_'+new Date().toISOString().split('T')[0]+'.'+format;
  document.body.appendChild(a); a.click(); a.remove(); window.URL.revokeObjectURL(url);
}

export async function elevateToAdministrator() {
  return jsonFetch('/api/system/elevate', { method:'POST' });
}

export async function fetchActivationStatus(): Promise<ActivationStatus> {
  const json = await jsonFetch('/api/activation/status');
  if (!json.success) throw new Error(json.error || 'Failed to read activation status');
  return json.data as ActivationStatus;
}

export async function activateWindows(): Promise<{ success: boolean; message: string; output: string }> {
  return jsonFetch('/api/activation/windows/activate', { method: 'POST' });
}

export async function activateOffice(): Promise<{ success: boolean; message: string; output: string }> {
  return jsonFetch('/api/activation/office/activate', { method: 'POST' });
}

 
export async function fetchNetworkSharingStatus(): Promise<NetworkSharingStatus> {
  const json = await jsonFetch('/api/network/sharing/status');
  if (!json.success) throw new Error(json.error || 'Failed to read network sharing status');
  return json.data as NetworkSharingStatus;
}

export async function enableNetworkSharing(confirmedTrustedNetwork: boolean): Promise<NetworkSharingActionResult> {
  return jsonFetch('/api/network/sharing/enable', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmedTrustedNetwork })
  });
}
