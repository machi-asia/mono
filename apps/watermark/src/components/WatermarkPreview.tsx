"use client";

import { useEffect, useRef, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import { Card } from "@mono/components";
import {
  drawWatermarkedCanvas,
  loadCorsSafeImage,
  type LoadedImageHandle,
} from "@/lib/watermark-engine";
import type { QueuedPhoto, SelectedWatermark, WatermarkSettings } from "@/lib/types";

export interface WatermarkPreviewProps {
  photo: QueuedPhoto | null;
  watermark: SelectedWatermark | null;
  settings: WatermarkSettings;
  photoIndex: number;
  photoCount: number;
}

export function WatermarkPreview({
  photo,
  watermark,
  settings,
  photoIndex,
  photoCount,
}: WatermarkPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const photoHandleRef = useRef<LoadedImageHandle | null>(null);
  const wmHandleRef = useRef<LoadedImageHandle | null>(null);
  const [dimensions, setDimensions] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!photo) {
      photoHandleRef.current?.revoke();
      photoHandleRef.current = null;
      return;
    }

    const source = photo.file ?? photo.remoteUrl ?? photo.previewUrl;
    loadCorsSafeImage(source)
      .then((handle) => {
        if (!active) {
          handle.revoke();
          return;
        }
        photoHandleRef.current?.revoke();
        photoHandleRef.current = handle;
        const w = handle.img.naturalWidth || handle.img.width;
        const h = handle.img.naturalHeight || handle.img.height;
        setDimensions(`${w} × ${h} px`);
        setPreviewError(null);
        if (canvasRef.current) {
          drawWatermarkedCanvas(
            canvasRef.current,
            handle.img,
            wmHandleRef.current?.img ?? null,
            settings,
            1280
          );
        }
      })
      .catch(() => {
        if (!active) return;
        setPreviewError("Could not load this photo for preview.");
      });

    return () => {
      active = false;
    };
    // Redraw on settings change happens in the dedicated effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo?.id]);

  useEffect(() => {
    let active = true;
    if (!watermark?.url) {
      wmHandleRef.current?.revoke();
      wmHandleRef.current = null;
      if (canvasRef.current && photoHandleRef.current) {
        drawWatermarkedCanvas(canvasRef.current, photoHandleRef.current.img, null, settings, 1280);
      }
      return;
    }

    loadCorsSafeImage(watermark.url)
      .then((handle) => {
        if (!active) {
          handle.revoke();
          return;
        }
        wmHandleRef.current?.revoke();
        wmHandleRef.current = handle;
        setPreviewError(null);
        if (canvasRef.current && photoHandleRef.current) {
          drawWatermarkedCanvas(
            canvasRef.current,
            photoHandleRef.current.img,
            handle.img,
            settings,
            1280
          );
        }
      })
      .catch(() => {
        if (!active) return;
        setPreviewError("Could not load watermark image. Try picking another image.");
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watermark?.url]);

  useEffect(() => {
    if (canvasRef.current && photoHandleRef.current) {
      drawWatermarkedCanvas(
        canvasRef.current,
        photoHandleRef.current.img,
        wmHandleRef.current?.img ?? null,
        settings,
        1280
      );
    }
  }, [settings]);

  useEffect(() => {
    return () => {
      photoHandleRef.current?.revoke();
      wmHandleRef.current?.revoke();
    };
  }, []);

  return (
    <Card>
      <div className="wm-preview-head">
        <div>
          <strong style={{ fontSize: "0.95rem" }}>Live Preview</strong>
          {photo ? (
            <div style={{ fontSize: "0.78rem", color: "var(--color-text-muted)", marginTop: "0.15rem" }}>
              {photo.name}
              {photoCount > 1 ? ` • Photo ${photoIndex + 1} of ${photoCount}` : ""}
              {dimensions ? ` • ${dimensions}` : ""}
            </div>
          ) : null}
        </div>
      </div>

      <div className="wm-preview-stage">
        {!photo ? (
          <div className="wm-preview-empty">
            <ImageIcon size={36} />
            <strong style={{ color: "var(--color-text)" }}>No photo selected yet</strong>
            <span style={{ fontSize: "0.84rem", maxWidth: "320px" }}>
              Choose your watermark in Step 1 and add one or more photos in Step 2 to see your live preview here.
            </span>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            className="wm-preview-canvas"
            aria-label={`Watermark preview for ${photo.name}`}
          />
        )}
      </div>

      {previewError ? (
        <div className="wm-error-text" role="alert" style={{ marginTop: "var(--space-2)" }}>
          {previewError}
        </div>
      ) : null}
    </Card>
  );
}
