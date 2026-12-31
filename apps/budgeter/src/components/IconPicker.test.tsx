import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IconPicker } from "./IconPicker";

describe("IconPicker", () => {
  it("filters Lucide icons and calls onChange on click", () => {
    const onChange = vi.fn();
    const onColorChange = vi.fn();
    render(
      <IconPicker
        value="Tag"
        onChange={onChange}
        color="violet"
        onColorChange={onColorChange}
      />
    );

    const search = screen.getByLabelText("Search icons");
    fireEvent.change(search, { target: { value: "youtube" } });

    const tvBtn = screen.getByRole("option", { name: "TV / Streaming" });
    fireEvent.click(tvBtn);
    expect(onChange).toHaveBeenCalledWith("Tv");

    fireEvent.click(screen.getByRole("button", { name: "Emerald" }));
    expect(onColorChange).toHaveBeenCalledWith("emerald");
  });
});
