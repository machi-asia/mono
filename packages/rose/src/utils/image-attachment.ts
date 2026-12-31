import type { ChatImageAttachment } from "../agent/gatewayClient";

export const MAX_RAW_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB pre-compression limit
export const MAX_IMAGE_DIMENSION = 1280;
export const IMAGE_QUALITY = 0.82;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read image file."));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.readAsDataURL(file);
  });
}

async function compressImageInBrowser(
  file: File,
  fallbackDataUrl: string
): Promise<{ dataUrl: string; mimeType: string }> {
  if (
    typeof document === "undefined" ||
    typeof createImageBitmap !== "function"
  ) {
    return { dataUrl: fallbackDataUrl, mimeType: file.type || "image/png" };
  }

  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    const longest = Math.max(width, height);
    const scale = longest > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / longest : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    if (scale === 1 && file.size <= 600 * 1024) {
      bitmap.close?.();
      return { dataUrl: fallbackDataUrl, mimeType: file.type || "image/png" };
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close?.();
      return { dataUrl: fallbackDataUrl, mimeType: file.type || "image/png" };
    }
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    bitmap.close?.();

    const targetMime = file.type === "image/png" ? "image/png" : "image/jpeg";
    const compressed = canvas.toDataURL(
      targetMime === "image/png" ? "image/webp" : "image/jpeg",
      IMAGE_QUALITY
    );
    const outMime = compressed.startsWith("data:image/webp")
      ? "image/webp"
      : compressed.startsWith("data:image/jpeg")
        ? "image/jpeg"
        : file.type || "image/png";

    if (compressed.length < fallbackDataUrl.length) {
      return { dataUrl: compressed, mimeType: outMime };
    }
    return { dataUrl: fallbackDataUrl, mimeType: file.type || "image/png" };
  } catch {
    return { dataUrl: fallbackDataUrl, mimeType: file.type || "image/png" };
  }
}

/**
 * Validates and prepares a user-selected image File into a compact base64 ChatImageAttachment
 * suitable for Rose AI multimodal vision requests across all apps.
 */
export async function prepareImageAttachment(file: File): Promise<ChatImageAttachment> {
  if (!file.type || !file.type.startsWith("image/")) {
    throw new Error("Only image files (PNG, JPEG, WebP, GIF) are supported.");
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error("Image is too large (maximum 15 MB).");
  }
  const rawDataUrl = await readFileAsDataUrl(file);
  const { dataUrl, mimeType } = await compressImageInBrowser(file, rawDataUrl);
  return {
    dataUrl,
    mimeType,
    name: file.name || "photo",
  };
}
