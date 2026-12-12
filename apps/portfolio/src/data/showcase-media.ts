export interface ShowreelVideoAsset {
  id: string;
  index: string;
  title: string;
  category: string;
  duration: string;
  videoUrl: string;
  posterUrl: string;
  description: string;
  span: "wide" | "tall" | "standard";
  tags: string[];
}

export interface RenderStillAsset {
  id: string;
  label: string;
  imageUrl: string;
  modeLabel: string;
}

export const MAIN_SHOWREEL: ShowreelVideoAsset = {
  id: "showreel-2026-master",
  index: "00",
  title: "Showreel 2026 — Systems & Motion",
  category: "MASTER REEL",
  duration: "01:24",
  videoUrl: "/videos/WebDev.webm",
  posterUrl: "/images/preview.webp",
  description:
    "Compiled archive of interactive web architectures, real-time shaders, kinetic typography systems, and procedural 3D tooling.",
  span: "wide",
  tags: ["Framer Motion", "Next.js", "3D Pipeline"],
};

export const SHOWREEL_BENTO_VIDEOS: ShowreelVideoAsset[] = [
  {
    id: "reel-web-systems",
    index: "01",
    title: "Web Systems & Interface Choreography",
    category: "FULL-STACK MOTION",
    duration: "00:38",
    videoUrl: "/videos/WebDev.webm",
    posterUrl: "/images/preview.webp",
    description:
      "Production Next.js platforms engineered with spring-physics micro-interactions, GPU-composited layout transitions, and deterministic state architecture.",
    span: "wide",
    tags: ["Next.js", "TypeScript", "Spring UI"],
  },
  {
    id: "reel-unity-physics",
    index: "02",
    title: "Real-Time Gameplay & Shader Physics",
    category: "INTERACTIVE ENGINE",
    duration: "00:46",
    videoUrl: "/videos/GameDev.webm",
    posterUrl: "/images/standard-hero.webp",
    description:
      "Custom C# collision solvers, procedural kinematics, and HLSL shader graphs built for responsive multi-platform gameplay loops.",
    span: "tall",
    tags: ["Unity", "C#", "Shader Graph"],
  },
  {
    id: "reel-blender-lookdev",
    index: "03",
    title: "Hard-Surface Lookdev & Topology",
    category: "3D PIPELINE",
    duration: "00:52",
    videoUrl: "/videos/Blender.webm",
    posterUrl: "/images/tilt-hero.webp",
    description:
      "Subdivision hard-surface assets, procedural PBR shading networks, and non-destructive Boolean study models baked for real-time viewports.",
    span: "standard",
    tags: ["Blender", "GLSL", "PBR"],
  },
  {
    id: "reel-concept-studies",
    index: "04",
    title: "Monochrome Silhouette & Form Studies",
    category: "VISUAL DIRECTION",
    duration: "00:29",
    videoUrl: "/videos/Drawings.webm",
    posterUrl: "/images/standard-cut-hero.webp",
    description:
      "Lineweight composition studies, architectural framing sketches, and keyframe blocking translated into digital interface motifs.",
    span: "standard",
    tags: ["Concept Art", "Composition", "Motion"],
  },
];

export const RENDER_STILLS: RenderStillAsset[] = [
  {
    id: "still-01",
    label: "STILL 01 // OBSIDIAN PASS",
    imageUrl: "/images/preview.webp",
    modeLabel: "SHADED BEAUTY",
  },
  {
    id: "still-02",
    label: "STILL 02 // ORTHO PROFILE",
    imageUrl: "/images/standard-hero.webp",
    modeLabel: "RIM SPECULAR",
  },
  {
    id: "still-03",
    label: "STILL 03 // CANTED AXON",
    imageUrl: "/images/tilt-hero.webp",
    modeLabel: "WIRE OVERLAY",
  },
  {
    id: "still-04",
    label: "STILL 04 // SECTION CUT",
    imageUrl: "/images/standard-cut-hero.webp",
    modeLabel: "INVERT MATTE",
  },
];
