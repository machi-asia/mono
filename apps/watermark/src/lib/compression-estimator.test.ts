import { describe, expect, it } from "vitest";
import {
  clampCompressionLevel,
  COMPRESSION_LEVEL_LABELS,
  estimateBatchCompression,
  formatCompactFileSize,
  formatEstimatedDuration,
} from "./compression-estimator";
import type { QueuedPhoto } from "./types";

function makePhoto(overrides: Partial<QueuedPhoto>): QueuedPhoto {
  return {
    id: overrides.id ?? "p1",
    name: overrides.name ?? "photo.png",
    previewUrl: overrides.previewUrl ?? "blob:photo",
    source: overrides.source ?? "local",
    ...overrides,
  };
}

describe("compression-estimator", () => {
  it("clamps levels to 0..6 integers and exposes readable labels", () => {
    expect(clampCompressionLevel(-3)).toBe(0);
    expect(clampCompressionLevel(2.6)).toBe(3);
    expect(clampCompressionLevel(99)).toBe(6);
    expect(clampCompressionLevel(Number.NaN)).toBe(6);
    expect(COMPRESSION_LEVEL_LABELS).toHaveLength(7);
    expect(COMPRESSION_LEVEL_LABELS[0]).toBe("Fastest");
    expect(COMPRESSION_LEVEL_LABELS[6]).toBe("Maximum");
  });

  it("formats durations and byte sizes cleanly", () => {
    expect(formatEstimatedDuration(0.4)).toBe("< 1s");
    expect(formatEstimatedDuration(4.24)).toBe("~4.2s");
    expect(formatEstimatedDuration(19.4)).toBe("~19s");
    expect(formatEstimatedDuration(76)).toBe("~1m 16s");
    expect(formatEstimatedDuration(120)).toBe("~2m");

    expect(formatCompactFileSize(0)).toBe("0 B");
    expect(formatCompactFileSize(512)).toBe("512 B");
    expect(formatCompactFileSize(2048)).toBe("2.0 KB");
    expect(formatCompactFileSize(2 * 1024 * 1024)).toBe("2.0 MB");
  });

  it("returns reference 4K estimates when no photos are queued", () => {
    const pngMax = estimateBatchCompression([], "image/png", 6);
    const pngMin = estimateBatchCompression([], "image/png", 0);
    expect(pngMax.photoCount).toBe(0);
    expect(pngMax.estimatedSeconds).toBeGreaterThan(pngMin.estimatedSeconds);
    expect(pngMax.reductionPercent).toBeGreaterThan(pngMin.reductionPercent);
    expect(pngMin.reductionPercent).toBe(0);
  });

  it("increases estimated time and reduction monotonically across levels and favors WebP savings", () => {
    const photos = [makePhoto({ width: 3840, height: 2160, sizeBytes: 10_000_000 })];

    let prevPngTime = 0;
    let prevPngReduction = -1;
    let prevWebpTime = 0;
    let prevWebpReduction = -1;

    for (let level = 0; level <= 6; level += 1) {
      const png = estimateBatchCompression(photos, "image/png", level);
      const webp = estimateBatchCompression(photos, "image/webp", level);

      expect(png.estimatedSeconds).toBeGreaterThan(prevPngTime);
      expect(png.reductionPercent).toBeGreaterThan(prevPngReduction);
      expect(webp.estimatedSeconds).toBeGreaterThan(prevWebpTime);
      expect(webp.reductionPercent).toBeGreaterThan(prevWebpReduction);
      expect(webp.reductionPercent).toBeGreaterThan(png.reductionPercent);

      prevPngTime = png.estimatedSeconds;
      prevPngReduction = png.reductionPercent;
      prevWebpTime = webp.estimatedSeconds;
      prevWebpReduction = webp.reductionPercent;
    }
  });

  it("sums time and saved bytes across all queued images and anchors PNG baselines to file size", () => {
    const one = makePhoto({
      id: "1",
      name: "one.png",
      width: 2000,
      height: 1000,
      sizeBytes: 2_000_000,
    });
    const two = makePhoto({
      id: "2",
      name: "two.png",
      width: 4000,
      height: 2000,
      sizeBytes: 8_000_000,
    });

    const singleEst = estimateBatchCompression([one], "image/png", 6);
    const secondEst = estimateBatchCompression([two], "image/png", 6);
    const batchEst = estimateBatchCompression([one, two], "image/png", 6);

    expect(singleEst.baselineBytes).toBe(2_000_000);
    expect(secondEst.baselineBytes).toBe(8_000_000);
    expect(batchEst.photoCount).toBe(2);
    expect(batchEst.baselineBytes).toBe(10_000_000);
    expect(batchEst.estimatedSeconds).toBeCloseTo(
      singleEst.estimatedSeconds + secondEst.estimatedSeconds,
      5
    );
    expect(batchEst.savedBytes).toBe(2_200_000);
    expect(batchEst.estimatedOutputBytes).toBe(7_800_000);
  });
});
