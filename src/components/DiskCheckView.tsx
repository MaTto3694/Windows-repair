import React, { useEffect, useState } from 'react';
import { 
  HardDrive, 
  Terminal, 
  Play, 
  AlertTriangle, 
  Calendar, 
  CheckCircle2, 
  RefreshCw,
  Clock,
  Search
} from 'lucide-react';
import { executeWhitelistedCommand, createLogEntry, fetchStorageDrives, scanLargestFiles, fetchStorageMonitorStatus, startStorageMonitor, stopStorageMonitor, fetchStorageActivity } from '../services/api';
import { StorageDrive, StorageScanResult, StorageActivityEntry, StorageMonitorStatus } from '../types';
import { ConfirmationModal } from './ConfirmationModal';

export const DiskCheckView: React.FC = () => {
  const [isRunning, setIsRunning] = useState(false);
  const [terminalOutput, setTerminalOutput] = useState('');
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [scheduledSuccess, setScheduledSuccess] = useState(false);
  const [storageDrives, setStorageDrives] = useState<StorageDrive[]>([]);
  const [selectedStorageDrive, setSelectedStorageDrive] = useState('');
  const [storageLoading, setStorageLoading] = useState(false);
  const [storageScanning, setStorageScanning] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [storageScan, setStorageScan] = useState<StorageScanResult | null>(null);
  const [showAllFolders, setShowAllFolders] = useState(false);
  const [storageMonitors, setStorageMonitors] = useState<StorageMonitorStatus[]>([]);
  const [storageActivity, setStorageActivity] = useState<StorageActivityEntry[]>([]);
  const [monitorActionBusy, setMonitorActionBusy] = useState(false);

  const loadStorageActivity = async (driveLetter: string) => {
    if (!driveLetter) return;
    try {
      const [monitors, events] = await Promise.all([
        fetchStorageMonitorStatus(),
        fetchStorageActivity(driveLetter, 150)
      ]);
      setStorageMonitors(monitors);
      setStorageActivity(events);
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : String(error));
    }
  };

  const toggleStorageMonitor = async () => {
    if (!selectedStorageDrive) return;
    setMonitorActionBusy(true);
    setStorageError('');
    try {
      const monitoring = storageMonitors.some((monitor) => monitor.driveLetter === selectedStorageDrive && monitor.running);
      if (monitoring) {
        await stopStorageMonitor(selectedStorageDrive);
      } else {
        await startStorageMonitor(selectedStorageDrive);
      }
      await loadStorageActivity(selectedStorageDrive);
      if (monitoring) await loadStorageDrives();
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : String(error));
    } finally {
      setMonitorActionBusy(false);
    }
  };

  const formatActivityType = (event: StorageActivityEntry): string => {
    if (event.eventType === 'space_change') return (event.deltaBytes || 0) > 0 ? 'Space used' : 'Space freed';
    if (event.eventType === 'monitor_warning') return 'Monitor notice';
    if (event.eventType === 'created') return 'File created';
    if (event.eventType === 'modified') return 'File changed';
    if (event.eventType === 'deleted') return 'File deleted / moved';
    return 'Path changed';
  };
  const storageMonitoring = storageMonitors.some((monitor) => monitor.driveLetter === selectedStorageDrive && monitor.running);

  useEffect(() => {
    if (!selectedStorageDrive || !storageMonitoring) return;
    const timer = window.setInterval(() => {
      void loadStorageActivity(selectedStorageDrive);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [selectedStorageDrive, storageMonitoring]);

  const formatStorageBytes = (bytes: number): string => {
    if (!Number.isFinite(bytes) || bytes < 0) return '—';
    if (bytes < 1024) return bytes + ' B';
    const units = ['KB', 'MB', 'GB', 'TB', 'PB'];
    let value = bytes;
    let unit = -1;
    do { value /= 1024; unit++; } while (value >= 1024 && unit < units.length - 1);
    return value.toFixed(value >= 10 ? 1 : 2) + ' ' + units[unit];
  };

  const formatDeltaBytes = (bytes: number): string => (bytes > 0 ? '+' : bytes < 0 ? '-' : '') + formatStorageBytes(Math.abs(bytes));

  const exportStorageReport = () => {
    if (!storageScan) return;
    const rows: Array<Array<string | number>> = [
      ['Trust Key Windows Repair - Storage Report', new Date().toLocaleString()],
      ['Drive', storageScan.driveLetter],
      ['Directories scanned', storageScan.scannedDirectories],
      ['Files scanned', storageScan.scannedFiles],
      ['Scan duration (seconds)', storageScan.durationSeconds],
      ['Partial scan', storageScan.truncated ? 'Yes' : 'No'],
      ['Recycle bin metadata entries detected', storageScan.recycleBinCount],
      ['Recycle bin listing truncated', storageScan.recycleBinTruncated ? 'Yes (latest 100 entries shown)' : 'No'],
      [],
      ['Largest folders (folder totals include descendants; do not sum overlapping rows)'],
      ['Folder path', 'Size bytes', 'Size'],
      ...storageScan.folders.map((folder) => [folder.path, folder.sizeBytes, formatStorageBytes(folder.sizeBytes)]),
      [],
      ['Largest files'],
      ['File path', 'Size bytes', 'Size', 'Created at', 'Last modified'],
      ...storageScan.files.map((file) => [file.path, file.sizeBytes, formatStorageBytes(file.sizeBytes), file.createdAt, file.lastModified]),
      [],
      ['Newest files (sorted by filesystem creation time; not guaranteed to be download time)'],
      ['File path', 'Size bytes', 'Size', 'Created at', 'Last modified'],
      ...storageScan.recentFiles.map((file) => [file.path, file.sizeBytes, formatStorageBytes(file.sizeBytes), file.createdAt, file.lastModified]),
      [],
      ['Current recycle bin entries'],
      ['Original path', 'Recorded size bytes', 'Recorded size', 'Deleted at'],
      ...storageScan.recycleBinItems.map((item) => [item.path, item.sizeBytes, formatStorageBytes(item.sizeBytes), item.deletedAt]),
      [],
      ['Observed storage activity (monitor must have been started for this drive)'],
      ['Timestamp', 'Event', 'Path', 'Size bytes', 'Delta bytes', 'Details'],
      ...storageActivity.map((event) => [event.timestamp, formatActivityType(event), event.path, typeof event.sizeBytes === 'number' ? event.sizeBytes : '', typeof event.deltaBytes === 'number' ? event.deltaBytes : '', event.message || ''])
    ];
    const csv = rows.map((row) => row.map((value) => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'TrustKey_Storage_Report_' + new Date().toISOString().replace(/[:.]/g, '-') + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };


  const loadStorageDrives = async () => {
    setStorageLoading(true);
    setStorageError('');
    try {
      const found = await fetchStorageDrives();
      setStorageDrives(found);
      setSelectedStorageDrive((current) =>
        found.some((drive) => drive.driveLetter === current)
          ? current
          : (found.find((drive) => drive.driveLetter === 'C:') || found[0])?.driveLetter || ''
      );
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : String(error));
    } finally {
      setStorageLoading(false);
    }
  };

  useEffect(() => { void loadStorageDrives(); }, []);

  useEffect(() => {
    if (selectedStorageDrive) void loadStorageActivity(selectedStorageDrive);
  }, [selectedStorageDrive]);

  const runLargestFileScan = async () => {
    if (!selectedStorageDrive) return;
    setStorageScanning(true);
    setStorageError('');
    setStorageScan(null);
    try {
      setStorageScan(await scanLargestFiles(selectedStorageDrive));
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : String(error));
    } finally {
      setStorageScanning(false);
    }
  };

  const runChkdskScan = async () => {
    setIsRunning(true);
    setTerminalOutput('Executing chkdsk C: /scan...\nExamining basic file system structure...\n');

    const result = await executeWhitelistedCommand('chkdsk C: /scan');
    setIsRunning(false);
    const output = result.stdout || result.stderr;
    setTerminalOutput(output);

    await createLogEntry({
      operation: 'CHKDSK_Scan',
      command: 'chkdsk C: /scan',
      exitCode: result.exitCode,
      output: result.stdout,
      errorOutput: result.stderr,
      result: result.exitCode === 0 ? 'COMPLETED' : 'FAILED'
    });
  };

  const handleChkdskFixClick = () => {
    // Show confirmation modal asking user if they want to attempt fix and schedule on reboot if locked
    setIsScheduleModalOpen(true);
  };

  const confirmScheduleChkdsk = async () => {
    setIsScheduleModalOpen(false);
    setIsRunning(true);
    setTerminalOutput('Executing chkdsk C: /f...\nChecking volume lock status...\n');

    const result = await executeWhitelistedCommand('chkdsk C: /f');
    setIsRunning(false);
    
    let output = result.stdout || result.stderr;
    const lower = output.toLowerCase();
    const scheduled = result.exitCode === 0 && (lower.includes('schedule') || lower.includes('cannot lock current drive') || lower.includes('would you like to schedule'));
    const completed = result.exitCode === 0 && !scheduled;

    if (scheduled) {
      setScheduledSuccess(true);
      output += '\n\n[CONFIRMED] Windows reported that CHKDSK scheduling is required/accepted for the next reboot.';
    } else if (completed) {
      setScheduledSuccess(false);
      output += '\n\n[COMPLETED] CHKDSK /f finished without requesting a reboot.';
    } else {
      setScheduledSuccess(false);
      output += '\n\n[FAILED] CHKDSK /f did not complete successfully. Review the output above.';
    }

    setTerminalOutput(output);

    await createLogEntry({
      operation: 'CHKDSK_Fix',
      command: 'chkdsk C: /f',
      exitCode: result.exitCode,
      output,
      errorOutput: result.stderr,
      result: scheduled ? 'SCHEDULED_FOR_REBOOT' : completed ? 'COMPLETED' : 'FAILED'
    });
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <HardDrive className="w-5 h-5 text-emerald-400" />
          Disk Check & File System Repair (CHKDSK)
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Detect and repair physical drive bad sectors, bad clusters, lost allocation units, and file system metadata errors on volume C:.
        </p>
      </div>

      {/* Read-only storage inventory and largest-file scan */}
      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-cyan-400" /> Storage Usage & Largest Files
            </h3>
            <p className="text-[11px] text-slate-400 mt-1">Read-only analysis. No files are deleted, moved, or changed.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void loadStorageDrives()} disabled={storageLoading || storageScanning} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200 disabled:opacity-50">
              {storageLoading ? 'Refreshing...' : 'Refresh Drive Space'}
            </button>
            <button onClick={exportStorageReport} disabled={!storageScan} className="px-3 py-2 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-xs font-bold text-white disabled:opacity-40">
              Export Storage Report (CSV)
            </button>
          </div>
        </div>

        {storageError && <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 rounded-xl p-3 text-xs">{storageError}</div>}

        {storageLoading && storageDrives.length === 0 ? (
          <div className="p-4 text-xs text-slate-400">Reading local drive space...</div>
        ) : storageDrives.length === 0 ? (
          <div className="p-4 bg-slate-950 rounded-xl text-xs text-slate-400">No local fixed drives were returned. This feature requires the app's backend to run on Windows.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {storageDrives.map((drive) => (
              <div key={drive.driveLetter} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-100">{drive.driveLetter} <span className="text-slate-400 font-normal">{drive.label}</span></div>
                    <div className="text-[10px] text-slate-500 mt-1">{drive.fileSystem}</div>
                  </div>
                  <span className={'text-xs font-bold ' + (drive.usagePercent >= 90 ? 'text-rose-400' : drive.usagePercent >= 75 ? 'text-amber-400' : 'text-emerald-400')}>{drive.usagePercent}% used</span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div className={'h-full rounded-full ' + (drive.usagePercent >= 90 ? 'bg-rose-500' : drive.usagePercent >= 75 ? 'bg-amber-500' : 'bg-cyan-500')} style={{ width: drive.usagePercent + '%' }} />
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div><div className="text-slate-500">Used</div><div className="font-semibold text-slate-200">{formatStorageBytes(drive.usedBytes)}</div></div>
                  <div><div className="text-slate-500">Free</div><div className="font-semibold text-slate-200">{formatStorageBytes(drive.freeBytes)}</div></div>
                  <div className="col-span-2 text-slate-500">Total capacity: <span className="text-slate-300">{formatStorageBytes(drive.totalBytes)}</span></div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-slate-800 pt-4 space-y-3">
          <div>
            <h4 className="text-xs font-bold text-slate-200">Find the largest files</h4>
            <p className="text-[11px] text-slate-400 mt-1">Scans a local drive for the 100 largest files. The scan skips junctions/symbolic links and protected system-volume folders, and has time and item limits.</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <select value={selectedStorageDrive} onChange={(event) => { setSelectedStorageDrive(event.target.value); setStorageScan(null); }} disabled={storageScanning || storageDrives.length === 0} className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200">
              {storageDrives.map((drive) => <option key={drive.driveLetter} value={drive.driveLetter}>{drive.driveLetter} — {drive.label} ({formatStorageBytes(drive.totalBytes)})</option>)}
            </select>
            <button onClick={() => void runLargestFileScan()} disabled={!selectedStorageDrive || storageScanning || storageLoading} className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50">
              {storageScanning ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              {storageScanning ? 'Scanning drive...' : 'Scan Largest Files'}
            </button>
          </div>

          {storageScanning && <div className="text-[11px] text-cyan-300">The read-only scan can take up to about 45 seconds. Some inaccessible files may be skipped by Windows.</div>}

          {storageScan && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="bg-slate-950 rounded-lg p-3"><div className="text-[10px] text-slate-500">Drive scanned</div><div className="text-sm font-bold text-slate-100">{storageScan.driveLetter}</div></div>
                <div className="bg-slate-950 rounded-lg p-3"><div className="text-[10px] text-slate-500">Files examined</div><div className="text-sm font-bold text-slate-100">{storageScan.scannedFiles.toLocaleString()}</div></div>
                <div className="bg-slate-950 rounded-lg p-3"><div className="text-[10px] text-slate-500">Folders examined</div><div className="text-sm font-bold text-slate-100">{storageScan.scannedDirectories.toLocaleString()}</div></div>
                <div className="bg-slate-950 rounded-lg p-3"><div className="text-[10px] text-slate-500">Time</div><div className="text-sm font-bold text-slate-100">{storageScan.durationSeconds}s</div></div>
              </div>
              {storageScan.truncated && <div className="bg-amber-500/10 border border-amber-500/30 text-amber-300 rounded-lg p-3 text-[11px]">This is a partial scan because a time or item limit was reached. Run again or scan another drive if you need more coverage.</div>}
              <div className="rounded-xl border border-slate-800 overflow-hidden">
                <div className="bg-slate-950 px-3 py-2 text-[11px] font-semibold text-slate-300">Largest files found ({storageScan.files.length})</div>
                <div className="overflow-auto max-h-[420px]">
                  {storageScan.files.length === 0 ? (
                    <div className="p-4 text-xs text-slate-400">No files were returned in the scanned portion of this drive.</div>
                  ) : (
                    <table className="w-full text-left text-[11px]">
                      <thead className="sticky top-0 bg-slate-950 text-slate-500">
                        <tr><th className="px-3 py-2">Size</th><th className="px-3 py-2">File path</th><th className="px-3 py-2">Modified</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {storageScan.files.map((file, index) => <tr key={file.path + index} className="align-top">
                          <td className="px-3 py-2 whitespace-nowrap font-bold text-cyan-300">{formatStorageBytes(file.sizeBytes)}</td>
                          <td className="px-3 py-2 text-slate-200 break-all min-w-[220px]">{file.path}</td>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-500">{file.lastModified ? new Date(file.lastModified).toLocaleString() : '—'}</td>
                        </tr>)}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {storageScan && (
          <div className="border-t border-slate-800 pt-4 space-y-4">
            <div>
              <h4 className="text-xs font-bold text-slate-200">Which folders consume the most space?</h4>
              <p className="text-[11px] text-slate-400 mt-1">Sizes include files inside nested folders. Parent and child totals overlap, so do not add these rows together.</p>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">{storageScan.folders.length} folder paths found in this scan</span>
              {storageScan.folders.length > 100 && <button onClick={() => setShowAllFolders((value) => !value)} className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] text-slate-200">{showAllFolders ? 'Show top 100' : 'Show all paths'}</button>}
            </div>
            <div className="rounded-xl border border-slate-800 overflow-hidden">
              <div className="overflow-auto max-h-[360px]">
                {storageScan.folders.length === 0 ? (
                  <div className="p-4 text-xs text-slate-400">No folder totals returned in this scan.</div>
                ) : (
                  <table className="w-full text-left text-[11px]">
                    <thead className="sticky top-0 bg-slate-950 text-slate-500"><tr><th className="px-3 py-2">Folder path</th><th className="px-3 py-2 whitespace-nowrap">Total including children</th></tr></thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {storageScan.folders.slice(0, showAllFolders ? storageScan.folders.length : 100).map((folder, index) => <tr key={folder.path + index} className="align-top">
                        <td className="px-3 py-2 text-slate-200 break-all">{folder.path}</td>
                        <td className="px-3 py-2 text-cyan-300 font-bold whitespace-nowrap">{formatStorageBytes(folder.sizeBytes)}</td>
                      </tr>)}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
            {storageScan.truncated && <p className="text-[11px] text-amber-300">Folder totals are partial because this scan reached a time or item limit.</p>}
          </div>
        )}

        {storageScan && (
          <div className="border-t border-slate-800 pt-4 space-y-3">
            <div>
              <h4 className="text-xs font-bold text-slate-200">Newest files found on this drive</h4>
              <p className="text-[11px] text-slate-400 mt-1">Sorted by Windows file creation time. This is a useful clue for recent downloads or installations, but Windows does not guarantee it is the actual download time.</p>
            </div>
            <div className="rounded-xl border border-slate-800 overflow-hidden">
              <div className="overflow-auto max-h-[360px]">
                {storageScan.recentFiles.length === 0 ? <div className="p-4 text-xs text-slate-400">No recent file entries returned.</div> : (
                  <table className="w-full text-left text-[11px]">
                    <thead className="sticky top-0 bg-slate-950 text-slate-500"><tr><th className="px-3 py-2">Size</th><th className="px-3 py-2">Path</th><th className="px-3 py-2">Created</th></tr></thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {storageScan.recentFiles.map((file, index) => <tr key={file.path + index} className="align-top">
                        <td className="px-3 py-2 text-cyan-300 font-bold whitespace-nowrap">{formatStorageBytes(file.sizeBytes)}</td>
                        <td className="px-3 py-2 text-slate-200 break-all min-w-[220px]">{file.path}</td>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{file.createdAt ? new Date(file.createdAt).toLocaleString() : '—'}</td>
                      </tr>)}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}

        {storageScan && (
          <div className="border-t border-slate-800 pt-4 space-y-3">
            <div>
              <h4 className="text-xs font-bold text-slate-200">Items currently in Recycle Bin</h4>
              <p className="text-[11px] text-slate-400 mt-1">This lists recoverable items whose deletion details Windows still has. It cannot reconstruct files that were permanently deleted before monitoring or emptied from the bin.</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <div className="bg-slate-950 rounded-lg p-3"><div className="text-[10px] text-slate-500">Entries detected</div><div className="text-sm font-bold text-slate-100">{storageScan.recycleBinCount}</div></div>
              <div className="bg-slate-950 rounded-lg p-3 col-span-1 sm:col-span-2"><div className="text-[10px] text-slate-500">Recorded sizes for listed entries</div><div className="text-sm font-bold text-slate-100">{formatStorageBytes(storageScan.recycleBinKnownBytes)}</div></div>
            </div>
            {storageScan.recycleBinTruncated && <div className="bg-amber-500/10 border border-amber-500/30 text-amber-300 rounded-lg p-3 text-[11px]">Windows reported more recycle-bin entries than this report lists. The table shows the 100 most recently deleted entries.</div>}
            <div className="rounded-xl border border-slate-800 overflow-hidden">
              <div className="overflow-auto max-h-[300px]">
                {storageScan.recycleBinItems.length === 0 ? <div className="p-4 text-xs text-slate-400">No readable recycle-bin metadata was returned for this drive.</div> : (
                  <table className="w-full text-left text-[11px]">
                    <thead className="sticky top-0 bg-slate-950 text-slate-500"><tr><th className="px-3 py-2">Recorded size</th><th className="px-3 py-2">Original path</th><th className="px-3 py-2">Deleted at</th></tr></thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {storageScan.recycleBinItems.map((item, index) => <tr key={item.path + item.deletedAt + index} className="align-top">
                        <td className="px-3 py-2 text-amber-300 font-bold whitespace-nowrap">{formatStorageBytes(item.sizeBytes)}</td>
                        <td className="px-3 py-2 text-slate-200 break-all min-w-[220px]">{item.path}</td>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{item.deletedAt ? new Date(item.deletedAt).toLocaleString() : '—'}</td>
                      </tr>)}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="border-t border-slate-800 pt-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-slate-200">Track what changes and when</h4>
              <p className="text-[11px] text-slate-400 mt-1">Monitoring runs only while this application backend is open. It logs observed file events and samples free space every minute.</p>
            </div>
            <button onClick={() => void toggleStorageMonitor()} disabled={!selectedStorageDrive || monitorActionBusy || storageLoading} className={'px-4 py-2 rounded-lg text-xs font-bold disabled:opacity-50 ' + (storageMonitors.some((monitor) => monitor.driveLetter === selectedStorageDrive && monitor.running) ? 'bg-rose-500/15 border border-rose-500/30 text-rose-300' : 'bg-emerald-600 text-white')}>
              {monitorActionBusy ? 'Please wait...' : storageMonitors.some((monitor) => monitor.driveLetter === selectedStorageDrive && monitor.running) ? 'Stop monitoring this drive' : 'Start monitoring this drive'}
            </button>
          </div>
          {storageMonitors.some((monitor) => monitor.driveLetter === selectedStorageDrive && monitor.running) && <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-[11px] text-emerald-200">Monitoring is running. The activity history is saved locally and will remain after the app closes, but the watcher itself stops when the app closes.</div>}
          <div className="text-[11px] text-amber-300/90">The log starts when you press Start; it cannot recover past activity. Windows can also drop file events during very heavy activity, so use the folder scan and free-space deltas together.</div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">Recent storage activity ({storageActivity.length})</span>
            <button onClick={() => void loadStorageActivity(selectedStorageDrive)} disabled={!selectedStorageDrive || monitorActionBusy} className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] text-slate-200">Refresh activity</button>
          </div>
          <div className="rounded-xl border border-slate-800 overflow-hidden">
            <div className="overflow-auto max-h-[360px]">
              {storageActivity.length === 0 ? <div className="p-4 text-xs text-slate-400">No recorded activity yet. Start monitoring to build a history.</div> : (
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 bg-slate-950 text-slate-500"><tr><th className="px-3 py-2">Time</th><th className="px-3 py-2">Event</th><th className="px-3 py-2">Path / Details</th><th className="px-3 py-2">Size / Change</th></tr></thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {storageActivity.map((event) => <tr key={event.id} className="align-top">
                      <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{new Date(event.timestamp).toLocaleString()}</td>
                      <td className={'px-3 py-2 whitespace-nowrap font-semibold ' + (event.eventType === 'deleted' ? 'text-amber-300' : event.eventType === 'space_change' && (event.deltaBytes || 0) > 0 ? 'text-rose-300' : event.eventType === 'monitor_warning' ? 'text-amber-300' : 'text-cyan-300')}>{formatActivityType(event)}</td>
                      <td className="px-3 py-2 text-slate-300 break-all min-w-[220px]">{event.path || event.message || '—'}{event.path && event.message ? <div className="text-slate-500 mt-1">{event.message}</div> : null}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-slate-300">{typeof event.deltaBytes === 'number' ? formatDeltaBytes(event.deltaBytes) : typeof event.sizeBytes === 'number' ? formatStorageBytes(event.sizeBytes) : 'Unknown'}</td>
                    </tr>)}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* CHKDSK /scan */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Online Mode</span>
            <span className="px-2 py-0.5 text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded font-mono">Non-Destructive</span>
          </div>
          <h3 className="text-sm font-bold text-slate-100">chkdsk C: /scan</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Runs an online non-intrusive scan while Windows is active. Checks indexing, security descriptors, and folder structure without locking the drive.
          </p>
          <button
            onClick={runChkdskScan}
            disabled={isRunning}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 font-semibold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {isRunning ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 text-emerald-400" />}
            <span>Run Online Disk Scan</span>
          </button>
        </div>

        {/* CHKDSK /f */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">Fix Mode</span>
            <span className="px-2 py-0.5 text-[10px] bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded font-mono">Requires Reboot</span>
          </div>
          <h3 className="text-sm font-bold text-slate-100">chkdsk C: /f</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Fixes errors on drive C:. If volume C: is currently in use by Windows, prompts for explicit user permission to schedule execution upon system restart.
          </p>
          <button
            onClick={handleChkdskFixClick}
            disabled={isRunning}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {isRunning ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Calendar className="w-4 h-4" />}
            <span>Schedule CHKDSK Fix Mode</span>
          </button>
        </div>
      </div>

      {/* Scheduled Success Notification Banner */}
      {scheduledSuccess && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4 flex items-center gap-3 text-emerald-300 text-xs">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <div>
            <strong>Disk Check Scheduled Successfully!</strong>
            <p className="text-[11px] text-emerald-400/80 mt-0.5">
              Windows will execute CHKDSK C: /f automatically during the next boot up sequence before loading system background processes.
            </p>
          </div>
        </div>
      )}

      {/* Terminal Output */}
      <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="bg-slate-900 px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400 font-mono">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-emerald-400" />
            <span>Administrator: Windows Disk Check Diagnostic Output</span>
          </div>
          <span>Drive C: Volume Status</span>
        </div>
        <pre className="p-4 text-xs font-mono text-emerald-300 leading-relaxed overflow-x-auto min-h-[160px] max-h-[320px]">
          {terminalOutput || '// Ready to perform disk check...\n// Select an option above.'}
        </pre>
      </div>

      {/* Reboot Schedule Modal */}
      <ConfirmationModal
        isOpen={isScheduleModalOpen}
        title="Schedule Disk Check on Next Restart?"
        message="The system drive C: is currently locked by active Windows processes. CHKDSK cannot dismount volume C: while Windows is running. Would you like to schedule a full disk check and repair for the next system restart?"
        confirmLabel="Schedule for Next Reboot"
        cancelLabel="Cancel"
        onConfirm={confirmScheduleChkdsk}
        onCancel={() => setIsScheduleModalOpen(false)}
      />
    </div>
  );
};
