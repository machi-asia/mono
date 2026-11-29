"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Skeleton } from "@mono/components";

export type AvatarRenderMode = "rendered" | "mesh" | "wireframe";

export interface Interactive3DAvatarProps {
  src?: string;
  title?: string;
  renderMode?: AvatarRenderMode;
  className?: string;
  onReady?: () => void;
  onProgress?: (percentage: number) => void;
  onError?: () => void;
}

function getTargetOrigin(): string {
  if (typeof window === "undefined") return "*";
  const origin = window.location?.origin;
  return origin && origin !== "null" ? origin : "*";
}

export function Interactive3DAvatar({
  src = "/models/girl/index.html",
  title = "Interactive 3D Avatar Scene",
  renderMode = "rendered",
  className = "",
  onReady,
  onProgress,
  onError,
}: Interactive3DAvatarProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const renderModeRef = useRef<AvatarRenderMode>(renderMode);
  const prevModeRef = useRef<AvatarRenderMode>(renderMode);
  const callbacksRef = useRef({ onReady, onProgress, onError });
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [progress, setProgress] = useState<number>(0);

  useEffect(() => {
    renderModeRef.current = renderMode;
  }, [renderMode]);

  useEffect(() => {
    callbacksRef.current = { onReady, onProgress, onError };
  }, [onReady, onProgress, onError]);

  const postToScene = useCallback((payload: Record<string, unknown>) => {
    const contentWin = iframeRef.current?.contentWindow;
    if (!contentWin) return;
    contentWin.postMessage(payload, getTargetOrigin());
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleMessage = (event: MessageEvent) => {
      const expectedOrigin = window.location?.origin;
      if (
        expectedOrigin &&
        expectedOrigin !== "null" &&
        event.origin &&
        event.origin !== expectedOrigin
      ) {
        return;
      }

      const contentWin = iframeRef.current?.contentWindow;
      if (event.source && contentWin && event.source !== contentWin) {
        return;
      }

      const data = event.data as { type?: unknown; percentage?: unknown } | null;
      if (!data || typeof data.type !== "string") return;

      if (data.type === "v3d:progress") {
        const pct = Math.max(0, Math.min(100, Math.round(Number(data.percentage) || 0)));
        setProgress(pct);
        callbacksRef.current.onProgress?.(pct);
      } else if (data.type === "v3d:ready") {
        setProgress(100);
        setStatus("ready");
        if (renderModeRef.current !== "rendered") {
          postToScene({ type: "v3d:setMode", mode: renderModeRef.current });
        }
        callbacksRef.current.onReady?.();
      } else if (data.type === "v3d:error") {
        setStatus("error");
        callbacksRef.current.onError?.();
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
    };
  }, [postToScene]);

  useEffect(() => {
    if (prevModeRef.current !== renderMode) {
      prevModeRef.current = renderMode;
      postToScene({ type: "v3d:setMode", mode: renderMode });
    }
  }, [renderMode, postToScene]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handlePointerMove = (e: PointerEvent) => {
      const iframe = iframeRef.current;
      if (!iframe) return;
      const rect = iframe.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));

      postToScene({
        type: "pointermove",
        x,
        y,
      });
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
    };
  }, [postToScene]);

  const handleIframeLoad = () => {
    postToScene({ type: "v3d:ping" });
  };

  return (
    <div
      className={`three-d-avatar-frame ${className}`.trim()}
      data-testid="interactive-3d-avatar"
      data-status={status}
      data-render-mode={renderMode}
    >
      {status === "loading" && (
        <div
          className="three-d-avatar-skeleton-overlay"
          data-testid="interactive-3d-avatar-loading"
        >
          <Skeleton variant="rectangular" width="100%" height="100%" />
          <span className="three-d-avatar-progress" aria-live="polite">
            Loading 3D scene... {progress}%
          </span>
        </div>
      )}

      {status === "error" && (
        <div
          className="three-d-avatar-error"
          data-testid="interactive-3d-avatar-error"
          role="status"
        >
          <span>Unable to load 3D scene. Please refresh to retry.</span>
        </div>
      )}

      <iframe
        ref={iframeRef}
        src={src}
        title={title}
        loading="lazy"
        data-testid="interactive-3d-iframe"
        className={`three-d-avatar-iframe ${
          status === "ready" ? "three-d-avatar-iframe-ready" : ""
        }`.trim()}
        onLoad={handleIframeLoad}
      />
    </div>
  );
}

export default Interactive3DAvatar;
