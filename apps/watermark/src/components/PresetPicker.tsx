"use client";

import { WATERMARK_PRESETS } from "@/lib/watermark-engine";
import type { WatermarkPreset } from "@/lib/types";

export interface PresetPickerProps {
  value: WatermarkPreset;
  onChange: (preset: WatermarkPreset) => void;
}

export function PresetPicker({ value, onChange }: PresetPickerProps) {
  return (
    <div
      className="wm-preset-grid"
      role="radiogroup"
      aria-label="Watermark placement preset"
    >
      {WATERMARK_PRESETS.map((preset) => {
        const active = preset.id === value;
        return (
          <button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={active}
            title={preset.description}
            className={`wm-preset-btn ${active ? "active" : ""}`}
            onClick={() => onChange(preset.id)}
          >
            <span
              className={`wm-preset-diagram wm-preset-diagram-${preset.id}`}
              aria-hidden="true"
            >
              {preset.id !== "tile" ? <span className="wm-preset-dot" /> : null}
            </span>
            <span className="wm-preset-label">{preset.label}</span>
          </button>
        );
      })}
    </div>
  );
}
