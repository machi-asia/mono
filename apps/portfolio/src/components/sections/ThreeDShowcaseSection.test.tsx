import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import ThreeDShowcaseSection from "./ThreeDShowcaseSection";

describe("ThreeDShowcaseSection", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders Verge3D 3D Showcase with handmade sketch-to-mesh description, badges, and no eyebrow/tooltip or tracking/recenter controls", () => {
    render(<ThreeDShowcaseSection />);

    expect(screen.getByTestId("three-d-showcase-section")).toHaveAttribute("id", "3d-showcase");
    expect(screen.getByRole("heading", { name: /3D Showcase/i })).toBeInTheDocument();
    expect(screen.getByTestId("three-d-parallax-panel-left")).toBeInTheDocument();
    expect(screen.getByTestId("three-d-parallax-panel-right")).toBeInTheDocument();
    expect(screen.getByTestId("three-d-invert-panel")).toHaveStyle({
      mixBlendMode: "difference",
    });
    expect(screen.getByTestId("three-d-marquee")).toBeInTheDocument();

    expect(
      screen.getByText(/Handmade from rough sketch to sculpted mesh with custom-made Blender shaders/i)
    ).toBeInTheDocument();

    const iframe = screen.getByTestId("interactive-3d-iframe");
    expect(iframe).toHaveAttribute("src", "/models/girl/index.html");

    for (const label of ["Handmade Mesh", "Custom Shaders", "Verge3D", "Eye Tracking"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    expect(screen.queryByText(/Interactive 3D Studio/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "How 3D eye tracking works" })
    ).not.toBeInTheDocument();

    expect(screen.queryByTestId("toggle-eye-tracking")).not.toBeInTheDocument();
    expect(screen.queryByTestId("recenter-avatar")).not.toBeInTheDocument();
  });

  it("switches between Rendered, Mesh, and Wireframe modes and posts v3d:setMode to the iframe", () => {
    render(<ThreeDShowcaseSection />);

    const iframe = screen.getByTestId("interactive-3d-iframe") as HTMLIFrameElement;
    const mockPostMessage = vi.fn();
    Object.defineProperty(iframe, "contentWindow", {
      value: { postMessage: mockPostMessage },
      configurable: true,
    });

    const avatar = screen.getByTestId("interactive-3d-avatar");
    const renderedBtn = screen.getByTestId("render-mode-rendered");
    const meshBtn = screen.getByTestId("render-mode-mesh");
    const wireframeBtn = screen.getByTestId("render-mode-wireframe");

    expect(renderedBtn).toHaveAttribute("aria-pressed", "true");
    expect(meshBtn).toHaveAttribute("aria-pressed", "false");
    expect(wireframeBtn).toHaveAttribute("aria-pressed", "false");
    expect(avatar).toHaveAttribute("data-render-mode", "rendered");

    fireEvent.click(meshBtn);
    expect(meshBtn).toHaveAttribute("aria-pressed", "true");
    expect(renderedBtn).toHaveAttribute("aria-pressed", "false");
    expect(avatar).toHaveAttribute("data-render-mode", "mesh");
    expect(mockPostMessage).toHaveBeenCalledWith(
      { type: "v3d:setMode", mode: "mesh" },
      expect.any(String)
    );

    fireEvent.click(wireframeBtn);
    expect(wireframeBtn).toHaveAttribute("aria-pressed", "true");
    expect(meshBtn).toHaveAttribute("aria-pressed", "false");
    expect(avatar).toHaveAttribute("data-render-mode", "wireframe");
    expect(mockPostMessage).toHaveBeenCalledWith(
      { type: "v3d:setMode", mode: "wireframe" },
      expect.any(String)
    );

    fireEvent.click(renderedBtn);
    expect(renderedBtn).toHaveAttribute("aria-pressed", "true");
    expect(avatar).toHaveAttribute("data-render-mode", "rendered");
    expect(mockPostMessage).toHaveBeenCalledWith(
      { type: "v3d:setMode", mode: "rendered" },
      expect.any(String)
    );
  });
});
