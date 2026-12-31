import { beforeEach, describe, expect, it } from "vitest";
import { loadSavedPreferences, savePreferences } from "./storage";
import { DEFAULT_WATERMARK_SETTINGS } from "./watermark-engine";

describe("watermark storage helpers", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns defaults when nothing is saved", () => {
    const loaded = loadSavedPreferences();
    expect(loaded.watermark).toBeNull();
    expect(loaded.settings).toEqual(DEFAULT_WATERMARK_SETTINGS);
  });

  it("persists and restores watermark and settings cleanly", () => {
    savePreferences({
      watermark: { id: "wm-1", name: "logo.png", url: "https://example.com/logo.png" },
      settings: { ...DEFAULT_WATERMARK_SETTINGS, preset: "tile", scale: 30, opacity: 50 },
    });

    const loaded = loadSavedPreferences();
    expect(loaded.watermark?.name).toBe("logo.png");
    expect(loaded.settings.preset).toBe("tile");
    expect(loaded.settings.scale).toBe(30);
    expect(loaded.settings.opacity).toBe(50);
  });
});
