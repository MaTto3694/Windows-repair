import fs from "fs";
import path from "path";

export interface AppSettings {
  language: "ar" | "en";
  commandTimeoutSec: number;
  thermalCutoffC: number;
  requireConfirmation: boolean;
  logRetentionDays: number;
  autoCreateRestorePoint: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: "ar",
  commandTimeoutSec: 900,
  thermalCutoffC: 90,
  requireConfirmation: true,
  logRetentionDays: 30,
  autoCreateRestorePoint: true,
};

export function getAppDataDir(): string {
  const dir = process.env.TRUSTKEY_APP_DATA || process.cwd();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getSettingsPath(): string {
  return path.join(getAppDataDir(), "settings.json");
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function sanitizeSettings(input: Partial<AppSettings> | null | undefined, base: AppSettings = DEFAULT_SETTINGS): AppSettings {
  const src = input || {};
  return {
    language: src.language === "en" || src.language === "ar" ? src.language : base.language,
    commandTimeoutSec: clamp(Number(src.commandTimeoutSec), 60, 3600, base.commandTimeoutSec),
    thermalCutoffC: clamp(Number(src.thermalCutoffC), 65, 100, base.thermalCutoffC),
    requireConfirmation: typeof src.requireConfirmation === "boolean" ? src.requireConfirmation : base.requireConfirmation,
    logRetentionDays: clamp(Number(src.logRetentionDays), 1, 365, base.logRetentionDays),
    autoCreateRestorePoint: typeof src.autoCreateRestorePoint === "boolean" ? src.autoCreateRestorePoint : base.autoCreateRestorePoint,
  };
}

let cachedSettings: AppSettings | null = null;

export function loadSettings(): AppSettings {
  if (cachedSettings) return cachedSettings;
  try {
    const raw = fs.readFileSync(getSettingsPath(), "utf8");
    const parsed = JSON.parse(raw);
    cachedSettings = sanitizeSettings(parsed, DEFAULT_SETTINGS);
  } catch {
    cachedSettings = { ...DEFAULT_SETTINGS };
  }
  return cachedSettings;
}

export function saveSettings(patch: Partial<AppSettings>): AppSettings {
  const current = loadSettings();
  const next = sanitizeSettings(patch, current);
  cachedSettings = next;
  try {
    fs.writeFileSync(getSettingsPath(), JSON.stringify(next, null, 2), "utf8");
  } catch (err) {
    console.error("Could not persist settings:", err);
  }
  return next;
}
