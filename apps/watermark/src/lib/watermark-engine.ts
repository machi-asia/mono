import type {
  OutputFormat,
  QueuedPhoto,
  WatermarkLayoutResult,
  WatermarkPlacement,
  WatermarkPreset,
  WatermarkSettings,
} from "./types";

export const DEFAULT_WATERMARK_SETTINGS: WatermarkSettings = {
  preset: "bottom-right",
  scale: 22,
  opacity: 65,
  tileSpacing: 45,
  tileAngle: -30,
  format: "image/jpeg",
  jpegQuality: 0.92,
};

export interface WatermarkPresetMeta {
  id: WatermarkPreset;
  label: string;
  description: string;
}

export const WATERMARK_PRESETS: readonly WatermarkPresetMeta[] = [
  { id: "bottom-right", label: "Bottom Right", description: "Classic corner stamp" },
  { id: "bottom-left", label: "Bottom Left", description: "Left corner stamp" },
  { id: "top-right", label: "Top Right", description: "Upper right corner" },
  { id: "top-left", label: "Top Left", description: "Upper left corner" },
  { id: "center", label: "Center", description: "Single middle stamp" },
  { id: "tile", label: "Repeating Pattern", description: "Covers entire picture" },
];

export function computeWatermarkPlacements(
  photoWidth: number,
  photoHeight: number,
  wmWidth: number,
  wmHeight: number,
  settings: WatermarkSettings
): WatermarkLayoutResult {
  const safePhotoW = Math.max(1, photoWidth);
  const safePhotoH = Math.max(1, photoHeight);
  const safeWmW = Math.max(1, wmWidth);
  const safeWmH = Math.max(1, wmHeight);

  const clampedScale = Math.min(80, Math.max(5, settings.scale));
  const width = Math.max(8, (safePhotoW * clampedScale) / 100);
  const aspect = safeWmH / safeWmW;
  const height = Math.max(8, width * aspect);

  const marginX = safePhotoW * 0.04;
  const marginY = safePhotoH * 0.04;
  const placements: WatermarkPlacement[] = [];

  if (settings.preset === "tile") {
    const clampedSpacing = Math.min(120, Math.max(10, settings.tileSpacing));
    const stepX = width + (width * clampedSpacing) / 100;
    const stepY = height + (width * clampedSpacing) / 100;
    const angleRad = (settings.tileAngle * Math.PI) / 180;
    const diag = Math.hypot(safePhotoW, safePhotoH);
    const halfSpan = diag / 2 + Math.max(width, height);
    const cx = safePhotoW / 2;
    const cy = safePhotoH / 2;
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);

    let rowIdx = 0;
    for (let v = -halfSpan; v <= halfSpan; v += stepY) {
      const stagger = rowIdx % 2 === 1 ? stepX * 0.5 : 0;
      for (let u = -halfSpan - stepX; u <= halfSpan + stepX; u += stepX) {
        const lu = u + stagger;
        const x = cx + lu * cos - v * sin;
        const y = cy + lu * sin + v * cos;
        const pad = Math.hypot(width, height) * 0.65;
        if (
          x >= -pad &&
          x <= safePhotoW + pad &&
          y >= -pad &&
          y <= safePhotoH + pad
        ) {
          placements.push({ x, y, rotationRad: angleRad });
        }
      }
      rowIdx += 1;
    }

    return { width, height, placements };
  }

  let x = safePhotoW / 2;
  let y = safePhotoH / 2;

  switch (settings.preset) {
    case "bottom-right":
      x = safePhotoW - marginX - width / 2;
      y = safePhotoH - marginY - height / 2;
      break;
    case "bottom-left":
      x = marginX + width / 2;
      y = safePhotoH - marginY - height / 2;
      break;
    case "top-right":
      x = safePhotoW - marginX - width / 2;
      y = marginY + height / 2;
      break;
    case "top-left":
      x = marginX + width / 2;
      y = marginY + height / 2;
      break;
    case "center":
      x = safePhotoW / 2;
      y = safePhotoH / 2;
      break;
  }

  placements.push({ x, y, rotationRad: 0 });
  return { width, height, placements };
}

export function buildWatermarkedFilename(
  originalName: string,
  format: OutputFormat
): string {
  const cleaned = originalName
    .trim()
    .replace(/\.[^.]+$/, "")
    .replace(/[\\/:*?"<>|]+/g, "_")
    .slice(0, 120);
  const base = cleaned || "photo";
  const ext = format === "image/png" ? "png" : "jpg";
  return `${base}-watermarked.${ext}`;
}

export interface LoadedImageHandle {
  img: HTMLImageElement;
  revoke: () => void;
}

function loadImageElement(src: string, crossOrigin?: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = crossOrigin;
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image for watermarking."));
    img.src = src;
  });
}

export async function loadCorsSafeImage(source: string | File): Promise<LoadedImageHandle> {
  if (typeof source !== "string") {
    const objectUrl = URL.createObjectURL(source);
    try {
      const img = await loadImageElement(objectUrl);
      return { img, revoke: () => URL.revokeObjectURL(objectUrl) };
    } catch (err) {
      URL.revokeObjectURL(objectUrl);
      throw err;
    }
  }

  if (source.startsWith("blob:") || source.startsWith("data:")) {
    const img = await loadImageElement(source);
    return { img, revoke: () => {} };
  }

  try {
    const res = await fetch(source, { mode: "cors" });
    if (res.ok) {
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      try {
        const img = await loadImageElement(objectUrl);
        return { img, revoke: () => URL.revokeObjectURL(objectUrl) };
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        throw err;
      }
    }
  } catch {
    // Fallback to crossOrigin image element below
  }

  const img = await loadImageElement(source, "anonymous");
  return { img, revoke: () => {} };
}

export function drawWatermarkedCanvas(
  canvas: HTMLCanvasElement,
  photoImg: HTMLImageElement,
  wmImg: HTMLImageElement | null,
  settings: WatermarkSettings,
  maxPreviewDim?: number
): void {
  const natW = photoImg.naturalWidth || photoImg.width || 1;
  const natH = photoImg.naturalHeight || photoImg.height || 1;

  let drawW = natW;
  let drawH = natH;
  if (maxPreviewDim && Math.max(natW, natH) > maxPreviewDim) {
    const ratio = maxPreviewDim / Math.max(natW, natH);
    drawW = Math.max(1, Math.round(natW * ratio));
    drawH = Math.max(1, Math.round(natH * ratio));
  }

  canvas.width = drawW;
  canvas.height = drawH;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, drawW, drawH);
  ctx.drawImage(photoImg, 0, 0, drawW, drawH);

  if (!wmImg) return;

  const wmNatW = wmImg.naturalWidth || wmImg.width || 1;
  const wmNatH = wmImg.naturalHeight || wmImg.height || 1;
  const layout = computeWatermarkPlacements(drawW, drawH, wmNatW, wmNatH, settings);
  const alpha = Math.min(1, Math.max(0.1, settings.opacity / 100));

  ctx.save();
  ctx.globalAlpha = alpha;
  for (const p of layout.placements) {
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.rotationRad !== 0) {
      ctx.rotate(p.rotationRad);
    }
    ctx.drawImage(
      wmImg,
      -layout.width / 2,
      -layout.height / 2,
      layout.width,
      layout.height
    );
    ctx.restore();
  }
  ctx.restore();
}

export async function renderWatermarkedBlob(
  photo: QueuedPhoto,
  watermarkUrl: string,
  settings: WatermarkSettings
): Promise<{ blob: Blob; filename: string }> {
  const photoSource = photo.file ?? photo.remoteUrl ?? photo.previewUrl;
  const [photoHandle, wmHandle] = await Promise.all([
    loadCorsSafeImage(photoSource),
    loadCorsSafeImage(watermarkUrl),
  ]);

  try {
    const canvas = document.createElement("canvas");
    drawWatermarkedCanvas(canvas, photoHandle.img, wmHandle.img, settings);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error("Could not export watermarked photo."));
        },
        settings.format,
        settings.format === "image/jpeg" ? settings.jpegQuality : undefined
      );
    });

    return {
      blob,
      filename: buildWatermarkedFilename(photo.name, settings.format),
    };
  } finally {
    photoHandle.revoke();
    wmHandle.revoke();
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
