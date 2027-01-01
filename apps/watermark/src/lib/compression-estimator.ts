import type { OutputFormat, QueuedPhoto } from "./types";

export const MIN_COMPRESSION_LEVEL = 0;
export const MAX_COMPRESSION_LEVEL = 6;

export const COMPRESSION_LEVEL_LABELS: readonly string[] = [
  "Fastest",
  "Very Fast",
  "Fast",
  "Balanced",
  "High",
  "Very High",
  "Maximum",
];

interface FormatEstimateProfile {
  /** Empirical single-threaded WASM seconds per megapixel for levels 0..6. */
  secondsPerMp: readonly number[];
  /** Empirical lossless size reduction ratio vs. standard unoptimized PNG for levels 0..6. */
  reductionRatio: readonly number[];
}

const FORMAT_PROFILES: Record<OutputFormat, FormatEstimateProfile> = {
  "image/png": {
    secondsPerMp: [0.08, 0.14, 0.24, 0.45, 0.85, 1.45, 2.3],
    reductionRatio: [0.0, 0.06, 0.11, 0.15, 0.18, 0.2, 0.22],
  },
  "image/webp": {
    secondsPerMp: [0.09, 0.16, 0.28, 0.5, 0.95, 1.6, 2.45],
    reductionRatio: [0.22, 0.27, 0.31, 0.35, 0.38, 0.41, 0.43],
  },
};

const REFERENCE_4K_MEGAPIXELS = (3840 * 2160) / 1_000_000;
const REFERENCE_4K_BASELINE_BYTES = 10_368_000;
const DEFAULT_1080P_MEGAPIXELS = 2.07;
const PER_PHOTO_OVERHEAD_SECONDS = 0.12;

export interface BatchCompressionEstimate {
  level: number;
  levelLabel: string;
  photoCount: number;
  estimatedSeconds: number;
  formattedTime: string;
  baselineBytes: number;
  estimatedOutputBytes: number;
  savedBytes: number;
  reductionPercent: number;
  formattedSavedBytes: string;
  formattedOutputBytes: string;
}

export function clampCompressionLevel(level: number): number {
  if (!Number.isFinite(level)) return MAX_COMPRESSION_LEVEL;
  return Math.min(MAX_COMPRESSION_LEVEL, Math.max(MIN_COMPRESSION_LEVEL, Math.round(level)));
}

export function formatEstimatedDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "< 1s";
  if (seconds < 1) return "< 1s";
  if (seconds < 10) return `~${seconds.toFixed(1)}s`;
  if (seconds < 60) return `~${Math.round(seconds)}s`;
  const totalSec = Math.round(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return secs > 0 ? `~${mins}m ${secs}s` : `~${mins}m`;
}

export function formatCompactFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function isPngPhoto(photo: QueuedPhoto): boolean {
  if (photo.file?.type === "image/png") return true;
  return /\.png$/i.test(photo.name);
}

function estimatePhotoBaseline(photo: QueuedPhoto): {
  megapixels: number;
  baselineBytes: number;
} {
  let megapixels = DEFAULT_1080P_MEGAPIXELS;
  if (photo.width && photo.height && photo.width > 0 && photo.height > 0) {
    megapixels = (photo.width * photo.height) / 1_000_000;
  } else if (photo.sizeBytes && photo.sizeBytes > 0) {
    const divisor = isPngPhoto(photo) ? 1_250_000 : 350_000;
    megapixels = Math.min(24, Math.max(0.25, photo.sizeBytes / divisor));
  }

  const sizeBytes = photo.sizeBytes && photo.sizeBytes > 0 ? photo.sizeBytes : 0;
  const baselineBytes =
    isPngPhoto(photo) && sizeBytes > 0
      ? sizeBytes
      : Math.max(sizeBytes, Math.round(megapixels * 1_250_000));

  return { megapixels, baselineBytes };
}

export function estimateBatchCompression(
  photos: readonly QueuedPhoto[],
  format: OutputFormat,
  compressionLevel: number
): BatchCompressionEstimate {
  const level = clampCompressionLevel(compressionLevel);
  const profile = FORMAT_PROFILES[format];
  const secPerMp = profile.secondsPerMp[level];
  const ratio = profile.reductionRatio[level];

  let estimatedSeconds = 0;
  let baselineBytes = 0;

  if (photos.length === 0) {
    estimatedSeconds = PER_PHOTO_OVERHEAD_SECONDS + REFERENCE_4K_MEGAPIXELS * secPerMp;
    baselineBytes = REFERENCE_4K_BASELINE_BYTES;
  } else {
    for (const photo of photos) {
      const sample = estimatePhotoBaseline(photo);
      estimatedSeconds += PER_PHOTO_OVERHEAD_SECONDS + sample.megapixels * secPerMp;
      baselineBytes += sample.baselineBytes;
    }
  }

  const savedBytes = Math.round(baselineBytes * ratio);
  const estimatedOutputBytes = Math.max(0, baselineBytes - savedBytes);
  const reductionPercent = Math.round(ratio * 100);

  return {
    level,
    levelLabel: COMPRESSION_LEVEL_LABELS[level],
    photoCount: photos.length,
    estimatedSeconds,
    formattedTime: formatEstimatedDuration(estimatedSeconds),
    baselineBytes,
    estimatedOutputBytes,
    savedBytes,
    reductionPercent,
    formattedSavedBytes: formatCompactFileSize(savedBytes),
    formattedOutputBytes: formatCompactFileSize(estimatedOutputBytes),
  };
}
