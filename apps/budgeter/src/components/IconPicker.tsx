"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  LABEL_COLOR_KEYS,
  LABEL_COLOR_TOKENS,
  searchIcons,
} from "@/lib/icons";
import type { BudgeterLabelColor } from "@/lib/types";

export interface IconPickerProps {
  value: string;
  onChange: (iconKey: string) => void;
  color?: BudgeterLabelColor;
  onColorChange?: (color: BudgeterLabelColor) => void;
  allowEmpty?: boolean;
}

export function IconPicker({
  value,
  onChange,
  color = "violet",
  onColorChange,
  allowEmpty = false,
}: IconPickerProps) {
  const [query, setQuery] = useState("");
  const icons = useMemo(() => searchIcons(query), [query]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
      <div style={{ position: "relative" }}>
        <Search
          size={14}
          style={{
            position: "absolute",
            left: "0.65rem",
            top: "50%",
            transform: "translateY(-50%)",
            color: "var(--color-text-muted)",
          }}
        />
        <input
          type="text"
          className="bdg-input"
          style={{ paddingLeft: "2rem" }}
          placeholder="Search Lucide icons (e.g. youtube, spotify, food, payday)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search icons"
        />
      </div>

      {onColorChange ? (
        <div className="bdg-color-dots" role="group" aria-label="Label color">
          {LABEL_COLOR_KEYS.map((key) => {
            const token = LABEL_COLOR_TOKENS[key];
            return (
              <button
                key={key}
                type="button"
                className={`bdg-color-dot ${color === key ? "selected" : ""}`}
                style={{ background: token.cssVar }}
                aria-label={token.name}
                title={token.name}
                onClick={() => onColorChange(key)}
              />
            );
          })}
        </div>
      ) : null}

      <div className="bdg-icon-picker-grid" role="listbox" aria-label="Icon options">
        {allowEmpty ? (
          <button
            type="button"
            className={`bdg-icon-picker-item ${!value ? "selected" : ""}`}
            onClick={() => onChange("")}
            title="Use label icon"
            aria-label="Use label icon"
            style={{ fontSize: "0.65rem", fontWeight: 700 }}
          >
            Auto
          </button>
        ) : null}
        {icons.map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            className={`bdg-icon-picker-item ${value === key ? "selected" : ""}`}
            onClick={() => onChange(key)}
            title={label}
            aria-label={label}
            aria-selected={value === key}
            role="option"
          >
            <Icon size={17} />
          </button>
        ))}
      </div>
    </div>
  );
}
