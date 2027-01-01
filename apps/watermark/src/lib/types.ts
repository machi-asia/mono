export type WatermarkPreset =
  | "bottom-right"
  | "bottom-left"
  | "top-right"
  | "top-left"
  | "center"
  | "tile";

export type OutputFormat = "image/png" | "image/webp";

export interface WatermarkSettings {
  preset: WatermarkPreset;
  /** Width of watermark as a percentage of the photo width (5..80). */
  scale: number;
  /** Opacity percentage (10..100). */
  opacity: number;
  /** Spacing between repeated tiles as a percentage of watermark width (10..120). */
  tileSpacing: number;
  /** Rotation angle in degrees for repeating full-picture mode (-45..45). */
  tileAngle: number;
  /** Export MIME format (strictly lossless PNG or WebP). */
  format: OutputFormat;
  /** Lossless compression effort level (0..6). */
  compressionLevel: number;
}

export interface SelectedWatermark {
  id: string;
  name: string;
  url: string;
}

export interface QueuedPhoto {
  id: string;
  name: string;
  previewUrl: string;
  source: "local" | "library";
  file?: File;
  remoteUrl?: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
}

export interface WatermarkPlacement {
  /** Center X position in canvas pixels. */
  x: number;
  /** Center Y position in canvas pixels. */
  y: number;
  /** Rotation in radians around (x, y). */
  rotationRad: number;
}

export interface WatermarkLayoutResult {
  width: number;
  height: number;
  placements: WatermarkPlacement[];
}
