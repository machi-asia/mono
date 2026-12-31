import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BudgetIcon, ICON_CATALOG, searchIcons } from "./icons";

describe("icons catalog", () => {
  it("provides a rich curated list of unique lucide-react icons", () => {
    expect(ICON_CATALOG.length).toBeGreaterThanOrEqual(55);
    const keys = new Set(ICON_CATALOG.map((i) => i.key));
    expect(keys.size).toBe(ICON_CATALOG.length);
  });

  it("matches icons by keyword such as youtube, spotify, or payday", () => {
    expect(searchIcons("youtube").some((i) => i.key === "Tv")).toBe(true);
    expect(searchIcons("spotify").some((i) => i.key === "Music")).toBe(true);
    expect(searchIcons("payday").some((i) => i.key === "Briefcase")).toBe(true);
    expect(searchIcons("").length).toBe(ICON_CATALOG.length);
  });

  it("falls back to Tag icon safely for unknown icon keys", () => {
    const { container } = render(<BudgetIcon name="UnknownCustomKey" size={18} />);
    expect(container.querySelector("svg")).toBeInTheDocument();
  });
});
