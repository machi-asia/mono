"use client";

import React, { useRef, useState } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { Box, Eclipse, Grid3x3 } from "lucide-react";
import { Button } from "@mono/components";
import Badge from "../Badge";
import Interactive3DAvatar, { type AvatarRenderMode } from "../Interactive3DAvatar";

const MARQUEE_TEXT = "MACHI_3D // EYE_TRACKING // VERGE3D // ";
const TECH_BADGES = [
  "Handmade Mesh",
  "Custom Shaders",
  "Verge3D",
  "Eye Tracking",
] as const;

const RENDER_MODES: {
  mode: AvatarRenderMode;
  label: string;
  icon: React.ReactNode;
}[] = [
  { mode: "rendered", label: "Rendered", icon: <Eclipse size={14} /> },
  { mode: "mesh", label: "Mesh", icon: <Box size={14} /> },
  { mode: "wireframe", label: "Wireframe", icon: <Grid3x3 size={14} /> },
];

export function ThreeDShowcaseSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [renderMode, setRenderMode] = useState<AvatarRenderMode>("rendered");

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end start"],
  });

  const backdropPanelLeftY = useTransform(scrollYProgress, [0, 1], [-36, 44]);
  const backdropPanelRightY = useTransform(scrollYProgress, [0, 1], [44, -36]);
  const invertPanelX = useTransform(scrollYProgress, [0, 1], ["-18%", "22%"]);
  const invertPanelRotate = useTransform(scrollYProgress, [0, 1], [-12, 16]);

  return (
    <section
      ref={sectionRef}
      id="3d-showcase"
      className="three-d-showcase-section"
      data-testid="three-d-showcase-section"
    >
      <motion.div
        aria-hidden="true"
        data-testid="three-d-parallax-panel-left"
        className="three-d-parallax-panel-left"
        style={{ y: backdropPanelLeftY }}
      />

      <motion.div
        aria-hidden="true"
        data-testid="three-d-parallax-panel-right"
        className="three-d-parallax-panel-right"
        style={{ y: backdropPanelRightY }}
      />

      <motion.div
        aria-hidden="true"
        data-testid="three-d-invert-panel"
        className="three-d-invert-panel invert-blend-shape"
        style={{
          mixBlendMode: "difference",
          x: invertPanelX,
          rotate: invertPanelRotate,
        }}
      />

      <div className="three-d-stage">
        <div
          className="three-d-marquee-wrap"
          data-testid="three-d-marquee"
          aria-hidden="true"
        >
          <div className="three-d-marquee-track">
            <span className="three-d-marquee-chunk">
              {MARQUEE_TEXT.repeat(3)}
            </span>
            <span className="three-d-marquee-chunk">
              {MARQUEE_TEXT.repeat(3)}
            </span>
          </div>
        </div>

        <div className="three-d-avatar-layer">
          <Interactive3DAvatar renderMode={renderMode} />
        </div>

        <div className="three-d-scrim" aria-hidden="true" />

        <div className="three-d-editorial">
          <h2 className="section-title">
            3D <span className="gradient-text">Showcase</span>
          </h2>

          <p className="three-d-description">
            Handmade from rough sketch to sculpted mesh with custom-made Blender
            shaders, rendered live in Verge3D with continuous cursor-driven head
            and eye tracking.
          </p>

          <div className="three-d-badges">
            {TECH_BADGES.map((badge) => (
              <Badge key={badge} variant="default">
                {badge}
              </Badge>
            ))}
          </div>

          <div
            className="three-d-mode-switcher"
            role="group"
            aria-label="3D Render Mode"
            data-testid="render-mode-switcher"
          >
            {RENDER_MODES.map(({ mode, label, icon }) => {
              const active = renderMode === mode;
              return (
                <Button
                  key={mode}
                  type="button"
                  variant={active ? "primary" : "ghost"}
                  size="sm"
                  icon={icon}
                  aria-pressed={active}
                  data-testid={`render-mode-${mode}`}
                  onClick={() => setRenderMode(mode)}
                >
                  {label}
                </Button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export default ThreeDShowcaseSection;
