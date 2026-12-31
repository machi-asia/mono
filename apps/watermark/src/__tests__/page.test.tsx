import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";

vi.mock("@mono/auth", () => ({
  AuthNavbar: ({ brand }: { brand: React.ReactNode }) => <nav>{brand}</nav>,
  useAuth: () => ({
    user: { id: "u1", is_anonymous: true },
    session: { access_token: "tok" },
    isLoading: false,
  }),
}));

vi.mock("@mono/components", async () => {
  const React = await import("react");
  return {
    Button: ({ children, onClick, disabled, type = "button" }: any) => (
      <button type={type} disabled={disabled} onClick={onClick}>
        {children}
      </button>
    ),
    Card: ({ children }: any) => <div>{children}</div>,
    Tooltip: () => null,
    MediaLibrary: ({ isOpen, modalTitle, onSelect }: any) =>
      isOpen ? (
        <div role="dialog" aria-label={modalTitle}>
          <button
            type="button"
            onClick={() =>
              onSelect?.({
                id: "wm-1",
                name: "brand-logo.png",
                url: "https://example.com/brand-logo.png",
                type: "image",
              })
            }
          >
            Select brand-logo.png
          </button>
        </div>
      ) : null,
  };
});

describe("Watermark HomePage workspace", () => {
  it("guides users through selecting a Media Library watermark and switching to repeating pattern controls", () => {
    localStorage.clear();
    render(<HomePage />);

    expect(screen.getByText("Add Watermark to Photos")).toBeInTheDocument();
    expect(screen.getByText("Choose Your Watermark")).toBeInTheDocument();
    expect(screen.queryByLabelText("Pattern spacing")).not.toBeInTheDocument();

    // Pick watermark from Media Library popup
    fireEvent.click(screen.getByRole("button", { name: /Choose from Media Library/i }));
    fireEvent.click(screen.getByRole("button", { name: "Select brand-logo.png" }));
    expect(screen.getByText("brand-logo.png")).toBeInTheDocument();

    // Switch preset to Repeating Pattern -> reveals spacing and tilt sliders
    fireEvent.click(screen.getByRole("radio", { name: "Repeating Pattern" }));
    expect(screen.getByLabelText("Pattern spacing")).toBeInTheDocument();
    expect(screen.getByLabelText("Tilt angle")).toBeInTheDocument();

    // Adjust scale slider
    const scaleSlider = screen.getByLabelText("Watermark size") as HTMLInputElement;
    fireEvent.change(scaleSlider, { target: { value: "40" } });
    expect(screen.getByText("40%")).toBeInTheDocument();
  });
});
