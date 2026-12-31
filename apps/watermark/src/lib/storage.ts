import type { SelectedWatermark, WatermarkSettings } from "./types";
import { DEFAULT_WATERMARK_SETTINGS } from "./watermark-engine";

const STORAGE_KEY = "machi_watermark_prefs_v1";

export interface SavedWatermarkPrefs {
  watermark: SelectedWatermark | null;
  settings: WatermarkSettings;
}

export function loadSavedPreferences(): SavedWatermarkPrefs {
  if (typeof window === "undefined") {
    return { watermark: null, settings: DEFAULT_WATERMARK_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { watermark: null, settings: DEFAULT_WATERMARK_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<SavedWatermarkPrefs>;
    const watermark =
      parsed.watermark &&
      typeof parsed.watermark.url === "string" &&
      typeof parsed.watermark.name === "string"
        ? parsed.watermark
        : null;
    const settings: WatermarkSettings = {
      ...DEFAULT_WATERMARK_SETTINGS,
      ...(parsed.settings ?? {}),
    };
    return { watermark, settings };
  } catch {
    return { watermark: null, settings: DEFAULT_WATERMARK_SETTINGS };
  }
}

export function savePreferences(prefs: SavedWatermarkPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}
