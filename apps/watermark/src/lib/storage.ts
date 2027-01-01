import type {
  OutputFormat,
  SelectedWatermark,
  WatermarkPreset,
  WatermarkSettings,
} from "./types";
import { DEFAULT_WATERMARK_SETTINGS } from "./watermark-engine";

const STORAGE_KEY = "machi_watermark_prefs_v1";
export const MAX_RECENT_WATERMARKS = 6;

const VALID_PRESETS: readonly WatermarkPreset[] = [
  "bottom-right",
  "bottom-left",
  "top-right",
  "top-left",
  "center",
  "tile",
];

const VALID_FORMATS: readonly OutputFormat[] = ["image/png", "image/webp"];

export interface SavedWatermarkPrefs {
  watermark: SelectedWatermark | null;
  settings: WatermarkSettings;
  recentWatermarks: SelectedWatermark[];
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function sanitizeWatermark(value: unknown): SelectedWatermark | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<SelectedWatermark>;
  if (
    typeof candidate.url !== "string" ||
    !candidate.url.trim() ||
    typeof candidate.name !== "string" ||
    !candidate.name.trim()
  ) {
    return null;
  }
  return {
    id: typeof candidate.id === "string" && candidate.id.trim() ? candidate.id : candidate.url,
    name: candidate.name,
    url: candidate.url,
  };
}

export function recordRecentWatermark(
  list: SelectedWatermark[],
  item: SelectedWatermark
): SelectedWatermark[] {
  const sanitized = sanitizeWatermark(item);
  if (!sanitized) return list;
  const filtered = list.filter(
    (existing) => existing.id !== sanitized.id && existing.url !== sanitized.url
  );
  return [sanitized, ...filtered].slice(0, MAX_RECENT_WATERMARKS);
}

function getDefaultPrefs(): SavedWatermarkPrefs {
  return {
    watermark: null,
    settings: { ...DEFAULT_WATERMARK_SETTINGS },
    recentWatermarks: [],
  };
}

export function loadSavedPreferences(): SavedWatermarkPrefs {
  if (typeof window === "undefined") {
    return getDefaultPrefs();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultPrefs();
    const parsed = JSON.parse(raw) as Partial<SavedWatermarkPrefs>;
    const watermark = sanitizeWatermark(parsed.watermark);

    const rawRecent = Array.isArray(parsed.recentWatermarks)
      ? parsed.recentWatermarks
      : [];
    let recentWatermarks: SelectedWatermark[] = [];
    for (const entry of rawRecent) {
      const valid = sanitizeWatermark(entry);
      if (valid) {
        recentWatermarks = recentWatermarks.filter(
          (existing) => existing.id !== valid.id && existing.url !== valid.url
        );
        recentWatermarks.push(valid);
      }
      if (recentWatermarks.length >= MAX_RECENT_WATERMARKS) break;
    }

    // Backwards compatibility with older v1 payloads that only saved `watermark`
    if (recentWatermarks.length === 0 && watermark) {
      recentWatermarks = [watermark];
    }

    const rawSettings = parsed.settings;
    const preset: WatermarkPreset =
      rawSettings && VALID_PRESETS.includes(rawSettings.preset as WatermarkPreset)
        ? (rawSettings.preset as WatermarkPreset)
        : DEFAULT_WATERMARK_SETTINGS.preset;
    const format: OutputFormat =
      rawSettings && VALID_FORMATS.includes(rawSettings.format as OutputFormat)
        ? (rawSettings.format as OutputFormat)
        : DEFAULT_WATERMARK_SETTINGS.format;

    const settings: WatermarkSettings = {
      preset,
      scale: clampNumber(rawSettings?.scale, 5, 80, DEFAULT_WATERMARK_SETTINGS.scale),
      opacity: clampNumber(rawSettings?.opacity, 10, 100, DEFAULT_WATERMARK_SETTINGS.opacity),
      tileSpacing: clampNumber(
        rawSettings?.tileSpacing,
        10,
        120,
        DEFAULT_WATERMARK_SETTINGS.tileSpacing
      ),
      tileAngle: clampNumber(
        rawSettings?.tileAngle,
        -45,
        45,
        DEFAULT_WATERMARK_SETTINGS.tileAngle
      ),
      format,
      compressionLevel: Math.round(
        clampNumber(
          rawSettings?.compressionLevel,
          0,
          6,
          DEFAULT_WATERMARK_SETTINGS.compressionLevel
        )
      ),
    };

    return { watermark, settings, recentWatermarks };
  } catch {
    return getDefaultPrefs();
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
