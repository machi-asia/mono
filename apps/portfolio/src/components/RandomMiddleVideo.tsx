"use client";

import React, { useCallback, useEffect, useRef } from "react";

export interface RandomMiddleVideoProps {
  src: string;
  ariaLabel?: string;
  className?: string;
}

export function computeRandomMiddleTime(
  duration: number,
  randomFn: () => number = Math.random
): number | null {
  if (!Number.isFinite(duration) || duration <= 0) {
    return null;
  }
  const raw = randomFn();
  const clamped = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0.5;
  return (0.25 + clamped * 0.5) * duration;
}

export function RandomMiddleVideo({
  src,
  ariaLabel,
  className,
}: RandomMiddleVideoProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasSeekedRef = useRef<boolean>(false);

  const seekAndPlay = useCallback((video: HTMLVideoElement | null) => {
    if (!video) return;

    if (!hasSeekedRef.current) {
      const target = computeRandomMiddleTime(video.duration);
      if (target !== null) {
        try {
          video.currentTime = target;
        } catch {
          // Ignore unseekable media errors in restricted environments
        }
        hasSeekedRef.current = true;
      }
    }

    if (typeof video.play === "function") {
      try {
        video.play()?.catch?.(() => {});
      } catch {
        // Ignore JSDOM or autoplay restriction errors
      }
    }
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    hasSeekedRef.current = false;
    if (!video) return;

    video.muted = true;
    if (video.readyState >= 1) {
      seekAndPlay(video);
    }
  }, [src, seekAndPlay]);

  const handleSeekAndPlay = (event: React.SyntheticEvent<HTMLVideoElement>) => {
    seekAndPlay(event.currentTarget);
  };

  return (
    <video
      ref={videoRef}
      src={src}
      muted
      loop
      playsInline
      preload="metadata"
      aria-label={ariaLabel}
      className={className}
      onLoadedMetadata={handleSeekAndPlay}
      onDurationChange={handleSeekAndPlay}
    />
  );
}

export default RandomMiddleVideo;
