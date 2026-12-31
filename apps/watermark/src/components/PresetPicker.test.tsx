import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PresetPicker } from "./PresetPicker";

describe("PresetPicker", () => {
  it("renders all 6 visual presets and calls onChange when selected", () => {
    const onChange = vi.fn();
    render(<PresetPicker value="bottom-right" onChange={onChange} />);

    expect(screen.getAllByRole("radio")).toHaveLength(6);
    expect(screen.getByRole("radio", { name: "Bottom Right" })).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("radio", { name: "Repeating Pattern" }));
    expect(onChange).toHaveBeenCalledWith("tile");
  });
});
