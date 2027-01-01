import { beforeEach, describe, expect, it } from "vitest";
import {
  MAX_RECENT_WATERMARKS,
  loadSavedPreferences,
  recordRecentWatermark,
  savePreferences,
} from "./storage";
import { DEFAULT_WATERMARK_SETTINGS } from "./watermark-engine";

describe("watermark storage helpers", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns defaults when nothing is saved", () => {
    const loaded = loadSavedPreferences();
    expect(loaded.watermark).toBeNull();
    expect(loaded.settings).toEqual(DEFAULT_WATERMARK_SETTINGS);
    expect(loaded.recentWatermarks).toEqual([]);
  });

  it("persists and restores watermark, all sliders, format, and recent watermarks cleanly", () => {
    const wm = { id: "wm-1", name: "logo.png", url: "https://example.com/logo.png" };
    const wm2 = { id: "wm-2", name: "sig.png", url: "https://example.com/sig.png" };
    savePreferences({
      watermark: wm,
      recentWatermarks: [wm, wm2],
      settings: {
        preset: "tile",
        scale: 30,
        opacity: 50,
        tileSpacing: 75,
        tileAngle: -20,
        format: "image/webp",
        compressionLevel: 4,
      },
    });

    const loaded = loadSavedPreferences();
    expect(loaded.watermark).toEqual(wm);
    expect(loaded.recentWatermarks).toEqual([wm, wm2]);
    expect(loaded.settings).toEqual({
      preset: "tile",
      scale: 30,
      opacity: 50,
      tileSpacing: 75,
      tileAngle: -20,
      format: "image/webp",
      compressionLevel: 4,
    });
  });

  it("deduplicates and caps recent watermarks to MAX_RECENT_WATERMARKS", () => {
    let list = [] as ReturnType<typeof recordRecentWatermark>;
    for (let i = 1; i <= MAX_RECENT_WATERMARKS + 2; i += 1) {
      list = recordRecentWatermark(list, {
        id: `wm-${i}`,
        name: `logo-${i}.png`,
        url: `https://example.com/logo-${i}.png`,
      });
    }
    expect(list).toHaveLength(MAX_RECENT_WATERMARKS);
    expect(list[0].id).toBe(`wm-${MAX_RECENT_WATERMARKS + 2}`);

    // Selecting an existing watermark moves it to the front without duplicating
    const reselected = recordRecentWatermark(list, {
      id: "wm-4",
      name: "logo-4.png",
      url: "https://example.com/logo-4.png",
    });
    expect(reselected).toHaveLength(MAX_RECENT_WATERMARKS);
    expect(reselected[0].id).toBe("wm-4");
  });

  it("clamps out-of-range slider values and migrates legacy jpeg payloads to lossless PNG", () => {
    localStorage.setItem(
      "machi_watermark_prefs_v1",
      JSON.stringify({
        watermark: { id: "legacy-1", name: "old.png", url: "https://example.com/old.png" },
        settings: {
          preset: "invalid-preset",
          scale: 999,
          opacity: 1,
          tileSpacing: -10,
          tileAngle: 180,
          format: "image/jpeg",
          jpegQuality: 0.92,
          compressionLevel: 99,
        },
      })
    );

    const loaded = loadSavedPreferences();
    expect(loaded.watermark?.id).toBe("legacy-1");
    expect(loaded.recentWatermarks).toEqual([
      { id: "legacy-1", name: "old.png", url: "https://example.com/old.png" },
    ]);
    expect(loaded.settings).toEqual({
      preset: DEFAULT_WATERMARK_SETTINGS.preset,
      scale: 80,
      opacity: 10,
      tileSpacing: 10,
      tileAngle: 45,
      format: "image/png",
      compressionLevel: 6,
    });
  });
});
