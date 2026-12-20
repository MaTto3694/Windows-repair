import fs from "fs";
import os from "os";
import path from "path";
import type { Express } from "express";
import { decodePowerShellRows, decodePowerShellValues, psQuote, runFileBuffer, runPowerShell } from "../core/exec";
import { updateDiagnosticReport, writeLogFile } from "../core/logs";
import { isAdmin, supportsOnlineDismRepair, windowsRoot } from "../core/os";
import { getAppDataDir } from "../core/settings";

type StorageActivityType = "created" | "modified" | "deleted" | "renamed" | "space_change" | "monitor_warning";

export interface StorageActivityRecord {
  id: string;
  timestamp: string;
  driveLetter: string;
  eventType: StorageActivityType;
  path: string;
  sizeBytes?: number;
  previousSizeBytes?: number;
  deltaBytes?: number;
  message?: string;
}

export interface SpaceCategoryItem {
  id: string;
  path: string;
  sizeBytes: number;
  safety: "safe" | "review" | "system";
  cleanable: boolean;
  explanationKey: string;
}

interface StorageWatchedFile {
  size: number;
  modifiedAt: number;
}

interface ActiveStorageMonitor {
  driveLetter: string;
  startedAt: string;
  watcher: fs.FSWatcher;
  knownFiles: Map<string, StorageWatchedFile>;
  lastSpaceCheck?: string;
  freeBytes?: number;
  totalBytes?: number;
}

const STORAGE_ACTIVITY_LIMIT = 5000;
const activeStorageMonitors = new Map<string, ActiveStorageMonitor>();
let storageActivity: StorageActivityRecord[] = [];
let storageActivityLoaded = false;
let storageActivitySaveTimer: NodeJS.Timeout | null = null;
let storageSpacePoller: NodeJS.Timeout | null = null;
let storageSpacePollRunning = false;

function getActivityFilePath(): string {
  return path.join(getAppDataDir(), "storage-activity.json");
}

function ensureActivityLoaded(): void {
  if (storageActivityLoaded) return;
  storageActivityLoaded = true;
  try {
    const persisted = JSON.parse(fs.readFileSync(getActivityFilePath(), "utf8"));
    if (Array.isArray(persisted)) storageActivity = persisted.slice(-STORAGE_ACTIVITY_LIMIT);
  } catch {
    // First run
  }
}

function persistStorageActivitySoon(): void {
  if (storageActivitySaveTimer) return;
  storageActivitySaveTimer = setTimeout(() => {
    storageActivitySaveTimer = null;
    try {
      fs.writeFileSync(
        getActivityFilePath(),
        JSON.stringify(storageActivity.slice(-STORAGE_ACTIVITY_LIMIT), null, 2),
        "utf8"
      );
    } catch (error) {
      console.error("Could not persist storage activity history:", error);
    }
  }, 400);
}

function recordStorageActivity(entry: Omit<StorageActivityRecord, "id" | "timestamp">): StorageActivityRecord {
  ensureActivityLoaded();
  const record: StorageActivityRecord = {
    ...entry,
    id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10),
    timestamp: new Date().toISOString(),
  };
  storageActivity.push(record);
  if (storageActivity.length > STORAGE_ACTIVITY_LIMIT) {
    storageActivity = storageActivity.slice(-STORAGE_ACTIVITY_LIMIT);
  }
  persistStorageActivitySoon();
  return record;
}

async function readStorageDriveMetric(driveLetter: string): Promise<{ totalBytes: number; freeBytes: number }> {
  const quotedDrive = psQuote(driveLetter);
  const script =
    "$d=Get-WmiObject -Class Win32_LogicalDisk|Where-Object{$_.DeviceID -eq " +
    quotedDrive +
    " -and $_.DriveType -eq 3}|Select-Object -First 1;if(-not $d){throw 'Drive not found or not a fixed local disk.'};$values=@($d.Size,$d.FreeSpace);foreach($value in $values){[Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value)))}";
  const fields = decodePowerShellValues((await runPowerShell(script, 15000)).stdout, 2);
  const totalBytes = Number(fields[0]);
  const freeBytes = Number(fields[1]);
  if (!Number.isFinite(totalBytes) || !Number.isFinite(freeBytes) || totalBytes <= 0 || freeBytes < 0 || freeBytes > totalBytes) {
    throw new Error("Windows returned invalid drive metrics.");
  }
  return { totalBytes, freeBytes };
}

async function pollWatchedStorageSpace(): Promise<void> {
  if (storageSpacePollRunning) return;
  storageSpacePollRunning = true;
  try {
    for (const monitor of activeStorageMonitors.values()) {
      try {
        const metric = await readStorageDriveMetric(monitor.driveLetter);
        const previousFree = monitor.freeBytes;
        monitor.freeBytes = metric.freeBytes;
        monitor.totalBytes = metric.totalBytes;
        monitor.lastSpaceCheck = new Date().toISOString();
        if (typeof previousFree === "number" && previousFree !== metric.freeBytes) {
          const deltaBytes = previousFree - metric.freeBytes;
          recordStorageActivity({
            driveLetter: monitor.driveLetter,
            eventType: "space_change",
            path: "",
            previousSizeBytes: previousFree,
            sizeBytes: metric.freeBytes,
            deltaBytes,
            message:
              deltaBytes > 0
                ? `Free space decreased by ${deltaBytes} bytes.`
                : `Free space increased by ${Math.abs(deltaBytes)} bytes.`,
          });
        }
      } catch (error) {
        recordStorageActivity({
          driveLetter: monitor.driveLetter,
          eventType: "monitor_warning",
          path: "",
          message: "Drive-space sampling failed: " + String(error),
        });
      }
    }
  } finally {
    storageSpacePollRunning = false;
  }
}

function stopStorageMonitor(driveLetter: string): boolean {
  const key = driveLetter.toUpperCase();
  const monitor = activeStorageMonitors.get(key);
  if (!monitor) return false;
  try {
    monitor.watcher.close();
  } catch {
    // ignore
  }
  activeStorageMonitors.delete(key);
  if (activeStorageMonitors.size === 0 && storageSpacePoller) {
    clearInterval(storageSpacePoller);
    storageSpacePoller = null;
  }
  recordStorageActivity({
    driveLetter: key,
    eventType: "monitor_warning",
    path: "",
    message: "Storage monitoring stopped.",
  });
  return true;
}

/**
 * Classifies a Windows file path to explain WHY it consumes space and whether it's safe to touch.
 */
export function classifyStoragePath(filePath: string): { explanationKey: string; safety: "safe" | "review" | "system" } {
  const low = filePath.toLowerCase();
  if (low.endsWith("\\hiberfil.sys")) return { explanationKey: "hiberfil", safety: "review" };
  if (low.endsWith("\\pagefile.sys") || low.endsWith("\\swapfile.sys")) return { explanationKey: "pagefile", safety: "system" };
  if (low.includes("\\windows\\winsxs\\")) return { explanationKey: "winsxs", safety: "system" };
  if (low.includes("\\windows\\softwaredistribution\\")) return { explanationKey: "windows_update", safety: "safe" };
  if (low.includes("\\windows\\temp\\") || low.includes("\\appdata\\local\\temp\\")) return { explanationKey: "temp", safety: "safe" };
  if (low.includes("\\windows.old\\")) return { explanationKey: "windows_old", safety: "review" };
  if (low.includes("\\minidump\\") || low.endsWith("memory.dmp") || low.includes("\\crashdumps\\")) {
    return { explanationKey: "crash_dumps", safety: "safe" };
  }
  if (low.includes("\\windows\\installer\\")) return { explanationKey: "windows_installer", safety: "system" };
  if (low.includes("\\$recycle.bin\\")) return { explanationKey: "recycle_bin", safety: "safe" };
  if (low.includes("\\downloads\\")) return { explanationKey: "downloads", safety: "review" };
  if (low.includes("\\appdata\\")) return { explanationKey: "appdata", safety: "review" };
  if (low.includes("\\programdata\\")) return { explanationKey: "programdata", safety: "review" };
  if (low.includes("\\windows\\system32\\") || low.includes("\\windows\\syswow64\\")) {
    return { explanationKey: "windows_core", safety: "system" };
  }
  if (/\.(iso|vhd|vhdx|vmdk|wim|esd|zip|rar|7z|mp4|mkv|avi)$/i.test(low)) {
    return { explanationKey: "large_media_archive", safety: "review" };
  }
  return { explanationKey: "general_file", safety: "review" };
}

/**
 * Parses Windows Recycle Bin $I metadata files accurately on BOTH:
 * - Version 1 (Windows Vista / 7 / 8): header 24 bytes, UTF-16LE path starts at offset 24
 * - Version 2 (Windows 10 / 11): header 28 bytes (bytes 24..27 = char count), UTF-16LE path starts at offset 28
 */
function readRecycleBinItems(rootDir: string): {
  items: Array<{ sizeBytes: number; path: string; name: string; deletedAt: string }>;
  totalCount: number;
  truncated: boolean;
} {
  const binDir = path.join(rootDir, "$Recycle.Bin");
  const rawMetaFiles: Array<{ fullPath: string; mtimeMs: number }> = [];
  try {
    if (!fs.existsSync(binDir)) return { items: [], totalCount: 0, truncated: false };
    const sids = fs.readdirSync(binDir, { withFileTypes: true });
    for (const sid of sids) {
      if (!sid.isDirectory()) continue;
      const sidPath = path.join(binDir, sid.name);
      try {
        const entries = fs.readdirSync(sidPath, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isFile() || !entry.name.startsWith("$I")) continue;
          const fullPath = path.join(sidPath, entry.name);
          try {
            const st = fs.statSync(fullPath);
            rawMetaFiles.push({ fullPath, mtimeMs: st.mtimeMs });
          } catch {
            // ignore
          }
        }
      } catch {
        // Skip SID folders owned by other users
      }
    }
  } catch {
    return { items: [], totalCount: 0, truncated: false };
  }

  rawMetaFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const totalCount = rawMetaFiles.length;
  const truncated = totalCount > 100;
  const items: Array<{ sizeBytes: number; path: string; name: string; deletedAt: string }> = [];

  for (const mf of rawMetaFiles.slice(0, 100)) {
    try {
      const buf = fs.readFileSync(mf.fullPath);
      if (buf.length < 26) continue;
      const version = Number(buf.readUInt32LE(0));
      const sizeLow = buf.readUInt32LE(8);
      const sizeHigh = buf.readUInt32LE(12);
      const sizeBytes = sizeHigh * 4294967296 + sizeLow;
      const ticksLow = buf.readUInt32LE(16);
      const ticksHigh = buf.readUInt32LE(20);
      const fileTime = ticksHigh * 4294967296 + ticksLow;
      const unixMs = Math.floor(fileTime / 10000) - 11644473600000;
      const deletedAt = Number.isFinite(unixMs) && unixMs > 0 ? new Date(unixMs).toISOString() : "";

      let originalPath = "";
      if (version === 2 && buf.length >= 28) {
        const charLen = buf.readUInt32LE(24);
        const byteLen = Math.min(buf.length - 28, charLen * 2);
        originalPath = buf.slice(28, 28 + byteLen).toString("utf16le").replace(/\u0000+$/g, "");
      } else {
        originalPath = buf.slice(24).toString("utf16le").replace(/\u0000+$/g, "");
      }
      if (!originalPath) continue;
      items.push({
        sizeBytes: Number.isFinite(sizeBytes) && sizeBytes >= 0 ? sizeBytes : 0,
        path: originalPath,
        name: path.win32.basename(originalPath) || originalPath,
        deletedAt,
      });
    } catch {
      // Skip malformed $I entries
    }
  }

  return { items, totalCount, truncated };
}

async function measureDirectoryFast(targetDir: string, maxFiles = 25000, maxMs = 4000): Promise<number> {
  const start = Date.now();
  let total = 0;
  let count = 0;
  try {
    const st = await fs.promises.lstat(targetDir);
    if (st.isSymbolicLink()) return 0;
    if (st.isFile()) return st.size;
  } catch {
    return 0;
  }

  const queue: string[] = [targetDir];
  while (queue.length > 0 && count < maxFiles && Date.now() - start < maxMs) {
    const dir = queue.shift()!;
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        queue.push(full);
      } else if (entry.isFile()) {
        count++;
        try {
          const st = await fs.promises.stat(full);
          total += st.size;
        } catch {
          // ignore
        }
        if (count >= maxFiles) break;
      }
    }
  }
  return total;
}

async function computeKnownCategories(driveLetter: string): Promise<SpaceCategoryItem[]> {
  const root = driveLetter.toUpperCase() + "\\";
  const winDir = windowsRoot();
  const userTemp = process.env.TEMP || process.env.TMP || path.join(os.homedir(), "AppData", "Local", "Temp");
  const isSystemDrive = winDir.toUpperCase().startsWith(driveLetter.toUpperCase());

  const targets: Array<{ id: string; p: string; safety: "safe" | "review" | "system"; cleanable: boolean; explanationKey: string }> =
    [];

  if (isSystemDrive) {
    targets.push(
      { id: "hiberfil", p: path.join(root, "hiberfil.sys"), safety: "review", cleanable: false, explanationKey: "hiberfil" },
      { id: "pagefile", p: path.join(root, "pagefile.sys"), safety: "system", cleanable: false, explanationKey: "pagefile" },
      { id: "user_temp", p: userTemp, safety: "safe", cleanable: true, explanationKey: "temp" },
      { id: "windows_temp", p: path.join(winDir, "Temp"), safety: "safe", cleanable: true, explanationKey: "temp" },
      {
        id: "windows_update_cache",
        p: path.join(winDir, "SoftwareDistribution", "Download"),
        safety: "safe",
        cleanable: true,
        explanationKey: "windows_update",
      },
      { id: "crash_dumps", p: path.join(winDir, "Minidump"), safety: "safe", cleanable: true, explanationKey: "crash_dumps" },
      { id: "memory_dmp", p: path.join(winDir, "MEMORY.DMP"), safety: "safe", cleanable: true, explanationKey: "crash_dumps" },
      { id: "prefetch", p: path.join(winDir, "Prefetch"), safety: "safe", cleanable: true, explanationKey: "prefetch" },
      { id: "wer_reports", p: path.join(process.env.ProgramData || "C:\\ProgramData", "Microsoft", "Windows", "WER"), safety: "safe", cleanable: true, explanationKey: "wer_reports" },
      { id: "windows_old", p: path.join(root, "Windows.old"), safety: "review", cleanable: false, explanationKey: "windows_old" },
      { id: "downloads", p: path.join(os.homedir(), "Downloads"), safety: "review", cleanable: false, explanationKey: "downloads" },
      { id: "winsxs", p: path.join(winDir, "WinSxS"), safety: "system", cleanable: false, explanationKey: "winsxs" }
    );
  }

  const results: SpaceCategoryItem[] = [];
  for (const t of targets) {
    const sizeBytes = await measureDirectoryFast(t.p, 15000, 2000);
    if (sizeBytes > 0) {
      results.push({
        id: t.id,
        path: t.p,
        sizeBytes,
        safety: t.safety,
        cleanable: t.cleanable,
        explanationKey: t.explanationKey,
      });
    }
  }
  results.sort((a, b) => b.sizeBytes - a.sizeBytes);
  return results;
}

/**
 * Node.js 12-compatible recursive directory content cleaner (skips locked/in-use files safely).
 */
async function cleanDirectoryContents(
  targetPath: string,
  removeSelf = false
): Promise<{ freedBytes: number; deletedFiles: number; skippedFiles: number }> {
  let freedBytes = 0;
  let deletedFiles = 0;
  let skippedFiles = 0;

  let stat: fs.Stats;
  try {
    stat = await fs.promises.lstat(targetPath);
  } catch {
    return { freedBytes, deletedFiles, skippedFiles };
  }
  if (stat.isSymbolicLink()) return { freedBytes, deletedFiles, skippedFiles };

  if (stat.isFile()) {
    try {
      await fs.promises.unlink(targetPath);
      return { freedBytes: stat.size, deletedFiles: 1, skippedFiles: 0 };
    } catch {
      return { freedBytes: 0, deletedFiles: 0, skippedFiles: 1 };
    }
  }

  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(targetPath, { withFileTypes: true });
  } catch {
    return { freedBytes, deletedFiles, skippedFiles };
  }

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(targetPath, entry.name);
    if (entry.isDirectory()) {
      const sub = await cleanDirectoryContents(full, true);
      freedBytes += sub.freedBytes;
      deletedFiles += sub.deletedFiles;
      skippedFiles += sub.skippedFiles;
    } else if (entry.isFile()) {
      try {
        const st = await fs.promises.stat(full);
        await fs.promises.unlink(full);
        freedBytes += st.size;
        deletedFiles++;
      } catch {
        skippedFiles++;
      }
    }
  }

  if (removeSelf) {
    try {
      await fs.promises.rmdir(targetPath);
    } catch {
      // Directory not empty or locked
    }
  }
  return { freedBytes, deletedFiles, skippedFiles };
}

export function registerStorageRoutes(app: Express): void {
  app.get("/api/storage/drives", async (_req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Local drive inventory requires a Windows host." });
    }
    try {
      const ps =
        "$items=Get-WmiObject -Class Win32_LogicalDisk|Where-Object{$_.DriveType -eq 3};foreach($d in $items){$values=@($d.DeviceID,$d.VolumeName,$d.FileSystem,$d.Size,$d.FreeSpace);$parts=@();foreach($value in $values){if($null -eq $value -or [string]$value -eq ''){$value='__EMPTY__'};$parts += [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$value))};[Console]::Out.WriteLine(($parts -join '|'))}";
      const rows = decodePowerShellRows((await runPowerShell(ps, 30000)).stdout, 5);
      const drives = rows
        .map((row) => {
          const totalBytes = Number(row[3]);
          const freeBytes = Number(row[4]);
          if (
            !/^[A-Z]:$/i.test(row[0]) ||
            !Number.isFinite(totalBytes) ||
            !Number.isFinite(freeBytes) ||
            totalBytes <= 0 ||
            freeBytes < 0 ||
            freeBytes > totalBytes
          ) {
            return null;
          }
          const usedBytes = totalBytes - freeBytes;
          return {
            driveLetter: row[0].toUpperCase(),
            label: row[1] || "Local Disk",
            fileSystem: row[2] || "Unknown",
            totalBytes,
            freeBytes,
            usedBytes,
            usagePercent: Math.round((usedBytes / totalBytes) * 100),
          };
        })
        .filter((d) => d !== null);
      res.json({ success: true, data: { drives } });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  // Fast breadth-first Node.js drive analyzer + space-hog explanations + Win7/10/11 Recycle Bin
  app.post("/api/storage/largest-files", async (req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Storage analysis requires a Windows host." });
    }
    const rawDrive = typeof req.body?.driveLetter === "string" ? req.body.driveLetter.trim() : "";
    const letter = rawDrive.replace(/:$/, "").toUpperCase();
    if (!/^[A-Z]$/.test(letter)) {
      return res.status(400).json({ success: false, error: "Select a valid local drive letter." });
    }

    const driveLetter = letter + ":";
    const root = driveLetter + "\\";
    const scanTestMode = process.env.TRUSTKEY_STORAGE_SCAN_TEST_MODE === "1";
    const maxDirs = scanTestMode ? 600 : 30000;
    const maxFiles = scanTestMode ? 15000 : 350000;
    const maxMs = scanTestMode ? 6000 : 35000;
    const startMs = Date.now();

    try {
      const metric = await readStorageDriveMetric(driveLetter);
      const folderSizes = new Map<string, number>();
      const topFiles: Array<{
        sizeBytes: number;
        path: string;
        createdAt: string;
        lastModified: string;
        explanationKey: string;
        safety: "safe" | "review" | "system";
      }> = [];
      const recentFiles: Array<{
        sizeBytes: number;
        path: string;
        createdAt: string;
        lastModified: string;
        createdMs: number;
        explanationKey: string;
        safety: "safe" | "review" | "system";
      }> = [];

      let scannedDirectories = 0;
      let scannedFiles = 0;
      let truncated = false;

      // Breadth-first queue ensures top-level folders (Users, Program Files, Windows) are all explored
      const queue: string[] = [root];
      while (queue.length > 0) {
        if (scannedDirectories >= maxDirs || scannedFiles >= maxFiles || Date.now() - startMs >= maxMs) {
          truncated = true;
          break;
        }
        const currentDir = queue.shift()!;
        scannedDirectories++;

        let entries: fs.Dirent[];
        try {
          entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
        } catch {
          continue;
        }

        for (const entry of entries) {
          if (entry.isSymbolicLink()) continue;
          const fullPath = path.join(currentDir, entry.name);
          if (entry.isDirectory()) {
            const lowerName = entry.name.toLowerCase();
            if (lowerName === "system volume information" || lowerName === "$recycle.bin") continue;
            queue.push(fullPath);
          } else if (entry.isFile()) {
            scannedFiles++;
            try {
              const st = await fs.promises.stat(fullPath);
              const sizeBytes = st.size;
              // Propagate size up to ancestor folders
              let parent = path.dirname(fullPath);
              while (parent && parent.length >= root.length) {
                if (parent.toLowerCase() !== root.toLowerCase()) {
                  folderSizes.set(parent, (folderSizes.get(parent) || 0) + sizeBytes);
                }
                const nextParent = path.dirname(parent);
                if (nextParent === parent) break;
                parent = nextParent;
              }

              // Track top 100 largest files
              if (topFiles.length < 100 || sizeBytes > topFiles[topFiles.length - 1].sizeBytes) {
                const cls = classifyStoragePath(fullPath);
                topFiles.push({
                  sizeBytes,
                  path: fullPath,
                  createdAt: st.birthtime ? st.birthtime.toISOString() : "",
                  lastModified: st.mtime ? st.mtime.toISOString() : "",
                  explanationKey: cls.explanationKey,
                  safety: cls.safety,
                });
                topFiles.sort((a, b) => b.sizeBytes - a.sizeBytes);
                if (topFiles.length > 100) topFiles.pop();
              }

              // Track top 50 newest files (>= 1MB or recent)
              const createdMs = st.birthtimeMs || st.mtimeMs || 0;
              if (recentFiles.length < 50 || createdMs > recentFiles[recentFiles.length - 1].createdMs) {
                const cls = classifyStoragePath(fullPath);
                recentFiles.push({
                  sizeBytes,
                  path: fullPath,
                  createdAt: st.birthtime ? st.birthtime.toISOString() : "",
                  lastModified: st.mtime ? st.mtime.toISOString() : "",
                  createdMs,
                  explanationKey: cls.explanationKey,
                  safety: cls.safety,
                });
                recentFiles.sort((a, b) => b.createdMs - a.createdMs);
                if (recentFiles.length > 50) recentFiles.pop();
              }
            } catch {
              // Skip unreadable/locked files
            }
            if (scannedFiles >= maxFiles) {
              truncated = true;
              break;
            }
          }
        }
      }

      const folders = Array.from(folderSizes.entries())
        .map(([folderPath, sizeBytes]) => {
          const cls = classifyStoragePath(folderPath + "\\");
          return { path: folderPath, sizeBytes, explanationKey: cls.explanationKey, safety: cls.safety };
        })
        .sort((a, b) => b.sizeBytes - a.sizeBytes)
        .slice(0, 150);

      const categories = await computeKnownCategories(driveLetter);
      const recycle = readRecycleBinItems(root);
      const durationSeconds = Math.max(0.1, Math.round(((Date.now() - startMs) / 1000) * 10) / 10);
      const monitor = activeStorageMonitors.get(driveLetter);

      updateDiagnosticReport({
        storage: {
          timestamp: new Date().toISOString(),
          driveLetter,
          freeBytes: metric.freeBytes,
          totalBytes: metric.totalBytes,
          topSpaceHogs: categories.slice(0, 8).map((c) => ({
            label: c.explanationKey,
            path: c.path,
            sizeBytes: c.sizeBytes,
          })),
        },
      });

      res.json({
        success: true,
        data: {
          driveLetter,
          scannedDirectories,
          scannedFiles,
          truncated,
          durationSeconds,
          categories,
          files: topFiles,
          recentFiles: recentFiles.map(({ createdMs: _ignored, ...rest }) => rest),
          folders,
          recycleBinItems: recycle.items,
          recycleBinCount: recycle.totalCount,
          recycleBinTruncated: recycle.truncated,
          recycleBinKnownBytes: recycle.items.reduce((sum, item) => sum + item.sizeBytes, 0),
          monitor: monitor
            ? {
                driveLetter: monitor.driveLetter,
                running: true,
                startedAt: monitor.startedAt,
                lastSpaceCheck: monitor.lastSpaceCheck,
                freeBytes: monitor.freeBytes,
                totalBytes: monitor.totalBytes,
              }
            : { driveLetter, running: false },
        },
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.stderr || e?.message || String(e) });
    }
  });

  // Safe Cleanup preview
  app.get("/api/storage/cleanup/preview", async (_req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "System cleanup requires a Windows host." });
    }
    try {
      const winDir = windowsRoot();
      const userTemp = process.env.TEMP || process.env.TMP || path.join(os.homedir(), "AppData", "Local", "Temp");
      const programData = process.env.ProgramData || "C:\\ProgramData";
      const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
      const hiberPath = path.join(winDir.slice(0, 3), "hiberfil.sys");

      const items = [
        { id: "user_temp", path: userTemp, requiresAdmin: false, sizeBytes: await measureDirectoryFast(userTemp) },
        { id: "windows_temp", path: path.join(winDir, "Temp"), requiresAdmin: true, sizeBytes: await measureDirectoryFast(path.join(winDir, "Temp")) },
        {
          id: "windows_update_cache",
          path: path.join(winDir, "SoftwareDistribution", "Download"),
          requiresAdmin: true,
          sizeBytes: await measureDirectoryFast(path.join(winDir, "SoftwareDistribution", "Download")),
        },
        {
          id: "crash_dumps",
          path: path.join(winDir, "Minidump"),
          requiresAdmin: true,
          sizeBytes:
            (await measureDirectoryFast(path.join(winDir, "Minidump"))) +
            (await measureDirectoryFast(path.join(winDir, "MEMORY.DMP"))) +
            (await measureDirectoryFast(path.join(localAppData, "CrashDumps"))),
        },
        {
          id: "wer_reports",
          path: path.join(programData, "Microsoft", "Windows", "WER"),
          requiresAdmin: true,
          sizeBytes: await measureDirectoryFast(path.join(programData, "Microsoft", "Windows", "WER")),
        },
        {
          id: "prefetch",
          path: path.join(winDir, "Prefetch"),
          requiresAdmin: true,
          sizeBytes: await measureDirectoryFast(path.join(winDir, "Prefetch")),
        },
        {
          id: "recycle_bin",
          path: "$Recycle.Bin",
          requiresAdmin: false,
          sizeBytes: readRecycleBinItems(winDir.slice(0, 3)).items.reduce((s, x) => s + x.sizeBytes, 0),
        },
        {
          id: "winsxs_cleanup",
          path: path.join(winDir, "WinSxS"),
          requiresAdmin: true,
          supported: supportsOnlineDismRepair(),
          sizeBytes: 0,
        },
      ];

      let hibernationEnabled = false;
      let hibernationSizeBytes = 0;
      try {
        const st = fs.statSync(hiberPath);
        hibernationEnabled = true;
        hibernationSizeBytes = st.size;
      } catch {
        hibernationEnabled = false;
      }

      res.json({
        success: true,
        data: {
          isAdmin: await isAdmin(),
          items,
          hibernation: { enabled: hibernationEnabled, sizeBytes: hibernationSizeBytes, path: hiberPath },
        },
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || String(e) });
    }
  });

  // Safe Cleanup execution
  app.post("/api/storage/cleanup/run", async (req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "System cleanup requires a Windows host." });
    }
    const selected: string[] = Array.isArray(req.body?.targets) ? req.body.targets : [];
    if (selected.length === 0) {
      return res.status(400).json({ success: false, error: "Select at least one cleanup category." });
    }

    const winDir = windowsRoot();
    const userTemp = process.env.TEMP || process.env.TMP || path.join(os.homedir(), "AppData", "Local", "Temp");
    const programData = process.env.ProgramData || "C:\\ProgramData";
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    const admin = await isAdmin();

    const results: Array<{
      id: string;
      status: "ok" | "skipped" | "error";
      freedBytes: number;
      deletedFiles: number;
      skippedFiles: number;
      message?: string;
    }> = [];

    for (const id of selected) {
      if (id === "user_temp") {
        const r = await cleanDirectoryContents(userTemp, false);
        results.push({ id, status: "ok", ...r });
      } else if (id === "windows_temp") {
        if (!admin) {
          results.push({ id, status: "skipped", freedBytes: 0, deletedFiles: 0, skippedFiles: 0, message: "Administrator privileges required." });
          continue;
        }
        const r = await cleanDirectoryContents(path.join(winDir, "Temp"), false);
        results.push({ id, status: "ok", ...r });
      } else if (id === "windows_update_cache") {
        if (!admin) {
          results.push({ id, status: "skipped", freedBytes: 0, deletedFiles: 0, skippedFiles: 0, message: "Administrator privileges required." });
          continue;
        }
        try {
          await runPowerShell("Stop-Service -Name wuauserv,BITS -Force -ErrorAction SilentlyContinue", 30000).catch(() => {});
          const r = await cleanDirectoryContents(path.join(winDir, "SoftwareDistribution", "Download"), false);
          await runPowerShell("Start-Service -Name BITS,wuauserv -ErrorAction SilentlyContinue", 30000).catch(() => {});
          results.push({ id, status: "ok", ...r });
        } catch (err) {
          results.push({ id, status: "error", freedBytes: 0, deletedFiles: 0, skippedFiles: 0, message: String(err) });
        }
      } else if (id === "crash_dumps") {
        if (!admin) {
          results.push({ id, status: "skipped", freedBytes: 0, deletedFiles: 0, skippedFiles: 0, message: "Administrator privileges required." });
          continue;
        }
        const r1 = await cleanDirectoryContents(path.join(winDir, "Minidump"), false);
        const r2 = await cleanDirectoryContents(path.join(winDir, "MEMORY.DMP"), false);
        const r3 = await cleanDirectoryContents(path.join(localAppData, "CrashDumps"), false);
        results.push({
          id,
          status: "ok",
          freedBytes: r1.freedBytes + r2.freedBytes + r3.freedBytes,
          deletedFiles: r1.deletedFiles + r2.deletedFiles + r3.deletedFiles,
          skippedFiles: r1.skippedFiles + r2.skippedFiles + r3.skippedFiles,
        });
      } else if (id === "wer_reports") {
        if (!admin) {
          results.push({ id, status: "skipped", freedBytes: 0, deletedFiles: 0, skippedFiles: 0, message: "Administrator privileges required." });
          continue;
        }
        const r1 = await cleanDirectoryContents(path.join(programData, "Microsoft", "Windows", "WER", "ReportArchive"), false);
        const r2 = await cleanDirectoryContents(path.join(programData, "Microsoft", "Windows", "WER", "ReportQueue"), false);
        results.push({
          id,
          status: "ok",
          freedBytes: r1.freedBytes + r2.freedBytes,
          deletedFiles: r1.deletedFiles + r2.deletedFiles,
          skippedFiles: r1.skippedFiles + r2.skippedFiles,
        });
      } else if (id === "prefetch") {
        if (!admin) {
          results.push({ id, status: "skipped", freedBytes: 0, deletedFiles: 0, skippedFiles: 0, message: "Administrator privileges required." });
          continue;
        }
        const r = await cleanDirectoryContents(path.join(winDir, "Prefetch"), false);
        results.push({ id, status: "ok", ...r });
      } else if (id === "recycle_bin") {
        try {
          const before = readRecycleBinItems(winDir.slice(0, 3)).items.reduce((s, x) => s + x.sizeBytes, 0);
          await runPowerShell(
            "if(Get-Command Clear-RecycleBin -ErrorAction SilentlyContinue){Clear-RecycleBin -Force -ErrorAction SilentlyContinue}else{$shell=New-Object -ComObject Shell.Application;$shell.NameSpace(10).Items()|ForEach-Object{Remove-Item $_.Path -Recurse -Force -ErrorAction SilentlyContinue}}",
            45000
          );
          results.push({ id, status: "ok", freedBytes: before, deletedFiles: 0, skippedFiles: 0 });
        } catch (err) {
          results.push({ id, status: "error", freedBytes: 0, deletedFiles: 0, skippedFiles: 0, message: String(err) });
        }
      } else if (id === "winsxs_cleanup") {
        if (!admin || !supportsOnlineDismRepair()) {
          results.push({
            id,
            status: "skipped",
            freedBytes: 0,
            deletedFiles: 0,
            skippedFiles: 0,
            message: !admin ? "Administrator privileges required." : "Not supported on Windows 7.",
          });
          continue;
        }
        try {
          const beforeMetric = await readStorageDriveMetric(winDir.slice(0, 2));
          const r = await runFileBuffer("dism.exe", ["/Online", "/Cleanup-Image", "/StartComponentCleanup"], {
            timeout: 900000,
          });
          const afterMetric = await readStorageDriveMetric(winDir.slice(0, 2));
          const freed = Math.max(0, afterMetric.freeBytes - beforeMetric.freeBytes);
          results.push({
            id,
            status: r.exitCode === 0 ? "ok" : "error",
            freedBytes: freed,
            deletedFiles: 0,
            skippedFiles: 0,
            message: r.exitCode === 0 ? "WinSxS component cleanup completed." : r.stderr || r.stdout,
          });
        } catch (err) {
          results.push({ id, status: "error", freedBytes: 0, deletedFiles: 0, skippedFiles: 0, message: String(err) });
        }
      }
    }

    const totalFreedBytes = results.reduce((sum, r) => sum + r.freedBytes, 0);
    writeLogFile(
      new Date().toISOString().slice(0, 10) + "_safe_cleanup.log",
      `Safe Cleanup\nTargets: ${selected.join(", ")}\nTotal Freed Bytes: ${totalFreedBytes}\nDetails:\n${JSON.stringify(results, null, 2)}`
    );

    res.json({ success: true, data: { totalFreedBytes, results } });
  });

  // Hibernation toggle (frees hiberfil.sys)
  app.post("/api/storage/hibernation", async (req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Requires Windows." });
    }
    if (!(await isAdmin())) {
      return res.status(403).json({ success: false, error: "Administrator privileges are required." });
    }
    const enable = req.body?.enable === true;
    try {
      const r = await runFileBuffer("powercfg.exe", ["/h", enable ? "on" : "off"], { timeout: 30000 });
      if (r.exitCode !== 0) {
        return res.status(500).json({ success: false, error: r.stderr || r.stdout || "powercfg failed." });
      }
      res.json({ success: true, enabled: enable });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || String(e) });
    }
  });

  app.get("/api/storage/monitor/status", (_req, res) => {
    const monitors = Array.from(activeStorageMonitors.values()).map((monitor) => ({
      driveLetter: monitor.driveLetter,
      running: true,
      startedAt: monitor.startedAt,
      lastSpaceCheck: monitor.lastSpaceCheck,
      freeBytes: monitor.freeBytes,
      totalBytes: monitor.totalBytes,
    }));
    res.json({ success: true, data: { monitors } });
  });

  app.get("/api/storage/activity", (req, res) => {
    ensureActivityLoaded();
    const rawDrive = typeof req.query.driveLetter === "string" ? req.query.driveLetter.trim() : "";
    const driveLetter = rawDrive ? rawDrive.replace(/:$/, "").toUpperCase() + ":" : "";
    if (driveLetter && !/^[A-Z]:$/.test(driveLetter)) {
      return res.status(400).json({ success: false, error: "Select a valid drive letter." });
    }
    const limitRaw = Number(req.query.limit || 250);
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(1000, Math.floor(limitRaw))) : 250;
    const events = storageActivity
      .filter((event) => !driveLetter || event.driveLetter === driveLetter)
      .slice(-limit)
      .reverse();
    res.json({ success: true, data: { events, totalRetained: storageActivity.length } });
  });

  app.post("/api/storage/monitor/start", async (req, res) => {
    if (process.platform !== "win32") {
      return res.status(501).json({ success: false, error: "Storage monitoring requires a Windows host." });
    }
    const rawDrive = typeof req.body?.driveLetter === "string" ? req.body.driveLetter.trim() : "";
    const letter = rawDrive.replace(/:$/, "").toUpperCase();
    if (!/^[A-Z]$/.test(letter)) return res.status(400).json({ success: false, error: "Select a valid drive letter." });
    const driveLetter = letter + ":";
    if (activeStorageMonitors.has(driveLetter)) {
      return res.json({ success: true, message: "Monitoring is already running.", data: { driveLetter, running: true } });
    }

    try {
      const root = driveLetter + "\\";
      const metric = await readStorageDriveMetric(driveLetter);
      const knownFiles = new Map<string, StorageWatchedFile>();
      // Exclude our own app data directory to prevent infinite feedback loops!
      const appDataPrefix = getAppDataDir().toLowerCase();

      const watcher = fs.watch(root, { recursive: true }, (eventType, filename) => {
        if (!filename) return;
        const relativePath = filename.toString();
        const fullPath = path.win32.resolve(root, relativePath);
        const lowerFull = fullPath.toLowerCase();
        if (!lowerFull.startsWith(root.toLowerCase())) return;
        if (lowerFull.startsWith(appDataPrefix)) return;

        setTimeout(() => {
          fs.stat(fullPath, (error, stats) => {
            const key = lowerFull;
            const previous = knownFiles.get(key);
            if (!error && stats.isFile()) {
              const current = { size: stats.size, modifiedAt: stats.mtimeMs };
              knownFiles.set(key, current);
              if (eventType === "change") {
                if (!previous || previous.size !== current.size || previous.modifiedAt !== current.modifiedAt) {
                  recordStorageActivity({
                    driveLetter,
                    eventType: "modified",
                    path: fullPath,
                    sizeBytes: current.size,
                    previousSizeBytes: previous ? previous.size : undefined,
                    deltaBytes: previous ? current.size - previous.size : undefined,
                  });
                }
              } else {
                recordStorageActivity({
                  driveLetter,
                  eventType: previous ? "modified" : "created",
                  path: fullPath,
                  sizeBytes: current.size,
                  previousSizeBytes: previous ? previous.size : undefined,
                  deltaBytes: previous ? current.size - previous.size : undefined,
                });
              }
            } else if (error && eventType === "rename") {
              const previousSize = previous ? previous.size : undefined;
              knownFiles.delete(key);
              recordStorageActivity({
                driveLetter,
                eventType: "deleted",
                path: fullPath,
                sizeBytes: previousSize,
              });
            }
          });
        }, 250);
      });

      const monitor: ActiveStorageMonitor = {
        driveLetter,
        startedAt: new Date().toISOString(),
        watcher,
        knownFiles,
        freeBytes: metric.freeBytes,
        totalBytes: metric.totalBytes,
        lastSpaceCheck: new Date().toISOString(),
      };
      watcher.on("error", (error) => {
        recordStorageActivity({
          driveLetter,
          eventType: "monitor_warning",
          path: "",
          message: "Filesystem watcher error: " + error.message,
        });
        stopStorageMonitor(driveLetter);
      });
      activeStorageMonitors.set(driveLetter, monitor);
      recordStorageActivity({
        driveLetter,
        eventType: "monitor_warning",
        path: "",
        message: "Storage monitoring started.",
      });
      if (!storageSpacePoller) {
        storageSpacePoller = setInterval(() => {
          void pollWatchedStorageSpace();
        }, 60000);
      }
      res.json({ success: true, message: "Storage monitoring started.", data: { driveLetter, running: true, startedAt: monitor.startedAt } });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e?.message || String(e) });
    }
  });

  app.post("/api/storage/monitor/stop", (req, res) => {
    const rawDrive = typeof req.body?.driveLetter === "string" ? req.body.driveLetter.trim() : "";
    const letter = rawDrive.replace(/:$/, "").toUpperCase();
    if (!/^[A-Z]$/.test(letter)) return res.status(400).json({ success: false, error: "Select a valid drive letter." });
    const stopped = stopStorageMonitor(letter + ":");
    res.json({ success: true, stopped, message: stopped ? "Storage monitoring stopped." : "Monitoring was not running." });
  });
}
