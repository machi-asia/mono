"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Download, FolderOpen, Stamp, X } from "lucide-react";
import { AuthNavbar, useAuth } from "@mono/auth";
import { Button, MediaLibrary, Tooltip, type MediaItem } from "@mono/components";
import { resolveSafeRoleFromUser } from "@mono/database";
import {
  estimateBatchCompression,
  MAX_COMPRESSION_LEVEL,
  MIN_COMPRESSION_LEVEL,
} from "@/lib/compression-estimator";
import {
  ExportCancelledError,
  type ExportPhase,
} from "@/lib/lossless-encoder";
import {
  loadSavedPreferences,
  recordRecentWatermark,
  savePreferences,
  type SavedWatermarkPrefs,
} from "@/lib/storage";
import {
  DEFAULT_WATERMARK_SETTINGS,
  renderWatermarkedBlob,
  triggerBlobDownload,
} from "@/lib/watermark-engine";
import { createStoreZip } from "@/lib/zip";
import type {
  OutputFormat,
  QueuedPhoto,
  SelectedWatermark,
  WatermarkSettings,
} from "@/lib/types";
import { PhotoDropzone } from "./PhotoDropzone";
import { PresetPicker } from "./PresetPicker";
import { WatermarkPreview } from "./WatermarkPreview";

let photoSeq = 1;
const noopSubscribe = () => () => {};

export function WatermarkWorkspace() {
  const { user } = useAuth();
  const userRole = useMemo(() => resolveSafeRoleFromUser(user), [user]);
  const isClient = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
  const [prefs, setPrefs] = useState<SavedWatermarkPrefs>(() =>
    loadSavedPreferences()
  );
  const watermark = isClient ? prefs.watermark : null;
  const recentWatermarks = isClient ? prefs.recentWatermarks : [];
  const settings = isClient ? prefs.settings : DEFAULT_WATERMARK_SETTINGS;
  const [photos, setPhotos] = useState<QueuedPhoto[]>([]);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [wmPickerOpen, setWmPickerOpen] = useState(false);
  const [photoPickerOpen, setPhotoPickerOpen] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [exportPhase, setExportPhase] = useState<ExportPhase | null>(null);
  const [exportProgress, setExportProgress] = useState({ current: 0, total: 0 });
  const [exportError, setExportError] = useState<string | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const probePhotoDimensions = useCallback((photo: QueuedPhoto) => {
    if (typeof Image === "undefined") return;
    const img = new Image();
    if (photo.source === "library") {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => {
      if (!mountedRef.current) return;
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (w <= 0 || h <= 0) return;
      setPhotos((prev) =>
        prev.some((p) => p.id === photo.id && (p.width !== w || p.height !== h))
          ? prev.map((p) => (p.id === photo.id ? { ...p, width: w, height: h } : p))
          : prev
      );
    };
    img.src = photo.previewUrl;
  }, []);

  useEffect(() => {
    if (!isClient) return;
    savePreferences(prefs);
  }, [isClient, prefs]);

  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
      for (const p of photos) {
        if (p.source === "local" && p.previewUrl.startsWith("blob:")) {
          URL.revokeObjectURL(p.previewUrl);
        }
      }
    };
    // Only abort exports and revoke remaining object URLs on unmount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedPhotoIndex = useMemo(() => {
    if (photos.length === 0) return -1;
    const found = photos.findIndex((p) => p.id === selectedPhotoId);
    return found >= 0 ? found : 0;
  }, [photos, selectedPhotoId]);

  const selectedPhoto = selectedPhotoIndex >= 0 ? photos[selectedPhotoIndex] : null;

  const updateSetting = <K extends keyof WatermarkSettings>(
    key: K,
    value: WatermarkSettings[K]
  ) => {
    setPrefs((prev) => ({
      ...prev,
      settings: { ...prev.settings, [key]: value },
    }));
  };

  const handleSelectWatermark = useCallback((item: Pick<MediaItem, "id" | "name" | "url">) => {
    const nextWatermark: SelectedWatermark = {
      id: item.id,
      name: item.name,
      url: item.url,
    };
    setPrefs((prev) => ({
      ...prev,
      watermark: nextWatermark,
      recentWatermarks: recordRecentWatermark(prev.recentWatermarks, nextWatermark),
    }));
    setWmPickerOpen(false);
    setExportError(null);
  }, []);

  const handleWatermarkDeleted = useCallback((item: MediaItem) => {
    setPrefs((prev) => {
      const matches = (entry: SelectedWatermark | null) =>
        Boolean(entry && (entry.id === item.id || entry.url === item.url));
      return {
        ...prev,
        watermark: matches(prev.watermark) ? null : prev.watermark,
        recentWatermarks: prev.recentWatermarks.filter(
          (entry) => entry.id !== item.id && entry.url !== item.url
        ),
      };
    });
  }, []);

  const handleAddFiles = useCallback((files: FileList | File[]) => {
    const incoming = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (incoming.length === 0) {
      setExportError("Please choose image files (JPG, PNG, or WebP).");
      return;
    }
    setExportError(null);
    const added: QueuedPhoto[] = incoming.map((file) => ({
      id: `local-${photoSeq++}-${Date.now()}`,
      name: file.name,
      previewUrl: URL.createObjectURL(file),
      source: "local",
      file,
      sizeBytes: file.size,
    }));
    setPhotos((prev) => {
      const next = [...prev, ...added];
      setSelectedPhotoId((curr) => curr ?? added[0].id);
      return next;
    });
    for (const item of added) {
      probePhotoDimensions(item);
    }
  }, [probePhotoDimensions]);

  const handleSelectLibraryPhoto = useCallback((item: MediaItem) => {
    const added: QueuedPhoto = {
      id: `lib-${item.id}-${photoSeq++}`,
      name: item.name,
      previewUrl: item.url,
      source: "library",
      remoteUrl: item.url,
      sizeBytes: item.size,
    };
    setPhotos((prev) => [...prev, added]);
    setSelectedPhotoId(added.id);
    setPhotoPickerOpen(false);
    setExportError(null);
    probePhotoDimensions(added);
  }, [probePhotoDimensions]);

  const handleRemovePhoto = useCallback((id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.source === "local" && target.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(target.previewUrl);
      }
      const next = prev.filter((p) => p.id !== id);
      setSelectedPhotoId((curr) => (curr === id ? (next[0]?.id ?? null) : curr));
      return next;
    });
  }, []);

  const handleClearAll = useCallback(() => {
    setPhotos((prev) => {
      for (const p of prev) {
        if (p.source === "local" && p.previewUrl.startsWith("blob:")) {
          URL.revokeObjectURL(p.previewUrl);
        }
      }
      return [];
    });
    setSelectedPhotoId(null);
    setExportError(null);
  }, []);

  const handleCancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
    exportAbortRef.current = null;
    setExporting(false);
    setExportPhase(null);
    setExportError(null);
  }, []);

  const handleDownloadSingle = useCallback(
    async (photo: QueuedPhoto) => {
      if (!watermark) {
        setExportError("Please pick a watermark image in Step 1 first.");
        return;
      }
      exportAbortRef.current?.abort();
      const controller = new AbortController();
      exportAbortRef.current = controller;

      setExporting(true);
      setExportPhase("rendering");
      setExportProgress({ current: 1, total: 1 });
      setExportError(null);
      try {
        const { blob, filename } = await renderWatermarkedBlob(
          photo,
          watermark.url,
          settings,
          {
            signal: controller.signal,
            onPhase: (phase) => {
              if (!controller.signal.aborted) {
                setExportPhase(phase);
              }
            },
          }
        );
        if (!controller.signal.aborted) {
          triggerBlobDownload(blob, filename);
        }
      } catch (err) {
        if (err instanceof ExportCancelledError || controller.signal.aborted) {
          return;
        }
        setExportError(
          err instanceof Error ? err.message : "Could not export this photo."
        );
      } finally {
        if (exportAbortRef.current === controller) {
          exportAbortRef.current = null;
          setExporting(false);
          setExportPhase(null);
        }
      }
    },
    [settings, watermark]
  );

  const handleDownloadAll = useCallback(async () => {
    if (!watermark) {
      setExportError("Please pick a watermark image in Step 1 first.");
      return;
    }
    if (photos.length === 0) {
      setExportError("Please add at least one photo in Step 2 first.");
      return;
    }
    if (photos.length === 1) {
      await handleDownloadSingle(photos[0]);
      return;
    }

    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;

    setExporting(true);
    setExportPhase("rendering");
    setExportProgress({ current: 0, total: photos.length });
    setExportError(null);
    try {
      const entries: Array<{ name: string; data: Uint8Array }> = [];
      for (let i = 0; i < photos.length; i += 1) {
        if (controller.signal.aborted) {
          throw new ExportCancelledError();
        }
        setExportProgress({ current: i + 1, total: photos.length });
        const { blob, filename } = await renderWatermarkedBlob(
          photos[i],
          watermark.url,
          settings,
          {
            signal: controller.signal,
            onPhase: (phase) => {
              if (!controller.signal.aborted) {
                setExportPhase(phase);
              }
            },
          }
        );
        const bytes = new Uint8Array(await blob.arrayBuffer());
        entries.push({ name: filename, data: bytes });
      }
      if (!controller.signal.aborted) {
        const zipBlob = createStoreZip(entries);
        const stamp = new Date().toISOString().slice(0, 10);
        triggerBlobDownload(zipBlob, `watermarked-photos-${stamp}.zip`);
      }
    } catch (err) {
      if (err instanceof ExportCancelledError || controller.signal.aborted) {
        return;
      }
      setExportError(
        err instanceof Error ? err.message : "Could not create ZIP file."
      );
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
        setExporting(false);
        setExportPhase(null);
      }
    }
  }, [handleDownloadSingle, photos, settings, watermark]);

  const compressionEstimate = useMemo(
    () => estimateBatchCompression(photos, settings.format, settings.compressionLevel),
    [photos, settings.format, settings.compressionLevel]
  );

  const canExport = Boolean(watermark && photos.length > 0 && !exporting);
  const progressPct =
    exportProgress.total > 0
      ? Math.round((exportProgress.current / exportProgress.total) * 100)
      : 0;
  const formatLabel = settings.format === "image/webp" ? "WebP" : "PNG";
  const exportButtonLabel = exporting
    ? exportPhase === "compressing"
      ? exportProgress.total > 1
        ? `Compressing lossless ${formatLabel} (${exportProgress.current} of ${exportProgress.total})…`
        : `Compressing lossless ${formatLabel}…`
      : exportProgress.total > 1
        ? `Rendering ${exportProgress.current} of ${exportProgress.total}…`
        : "Rendering photo…"
    : photos.length > 1
      ? `Download All (${photos.length} photos .zip)`
      : "Download Watermarked Photo";

  return (
    <div className="wm-body">
      <AuthNavbar
        variant="tabs"
        showDisplayMenuItem
        brand={
          <span className="wm-brand">
            <Stamp size={20} className="wm-brand-icon" />
            <span>Watermark</span>
          </span>
        }
      />

      <main className="wm-main">
        <header className="wm-header">
          <div>
            <h1 className="wm-title">Add Watermark to Photos</h1>
            <p className="wm-subtitle">
              Follow 3 simple steps below. Works for 1 photo or a whole batch — everything runs privately on your device.
            </p>
          </div>
        </header>

        <div className="wm-studio-grid">
          <div className="wm-controls-col">
            {/* Step 1: Watermark from Media Library */}
            <section className="wm-step" aria-label="Step 1: Choose your watermark">
              <div className="wm-step-head">
                <span className="wm-step-num">1</span>
                <h2 className="wm-step-title">Choose Your Watermark</h2>
              </div>
              <p className="wm-step-desc">
                Pick your saved logo or signature from the Media Library (or upload a new one right inside the popup).
              </p>

              {watermark ? (
                <div className="wm-selected-wm">
                  <div className="wm-selected-wm-meta">
                    <img
                      src={watermark.url}
                      alt={watermark.name}
                      className="wm-selected-wm-thumb"
                    />
                    <div style={{ minWidth: 0 }}>
                      <div className="wm-selected-wm-name" title={watermark.name}>
                        {watermark.name}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                        Saved for next time
                      </div>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setWmPickerOpen(true)}
                  >
                    Change
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => setWmPickerOpen(true)}
                >
                  <FolderOpen size={16} /> Choose from Media Library
                </Button>
              )}

              {recentWatermarks.length > 0 ? (
                <div className="wm-recent-wrap" aria-label="Recently used watermarks">
                  <div className="wm-recent-label">Recently Used</div>
                  <div className="wm-recent-list">
                    {recentWatermarks.map((item) => {
                      const isActive = watermark?.url === item.url;
                      return (
                        <button
                          key={`${item.id}-${item.url}`}
                          type="button"
                          className={`wm-recent-chip ${isActive ? "active" : ""}`}
                          aria-pressed={isActive}
                          title={item.name}
                          onClick={() => handleSelectWatermark(item)}
                        >
                          <img
                            src={item.url}
                            alt=""
                            className="wm-recent-thumb"
                          />
                          <span className="wm-recent-name">{item.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </section>

            {/* Step 2: Photos */}
            <section className="wm-step" aria-label="Step 2: Add photos">
              <div className="wm-step-head">
                <span className="wm-step-num">2</span>
                <h2 className="wm-step-title">Add Your Photos</h2>
              </div>
              <PhotoDropzone
                photos={photos}
                selectedPhotoId={selectedPhoto?.id ?? null}
                onAddFiles={handleAddFiles}
                onOpenLibrary={() => setPhotoPickerOpen(true)}
                onSelectPhoto={setSelectedPhotoId}
                onRemovePhoto={handleRemovePhoto}
                onClearAll={handleClearAll}
                onDownloadSingle={(p) => void handleDownloadSingle(p)}
                canDownload={Boolean(watermark) && !exporting}
              />
            </section>

            {/* Step 3: Pattern, Size, Opacity & Export */}
            <section className="wm-step" aria-label="Step 3: Style and download">
              <div className="wm-step-head">
                <span className="wm-step-num">3</span>
                <h2 className="wm-step-title">Pick Pattern &amp; Download</h2>
              </div>

              <PresetPicker
                value={settings.preset}
                onChange={(preset) => updateSetting("preset", preset)}
              />

              <div className="wm-slider-group">
                <label className="wm-slider-field">
                  <span className="wm-slider-head">
                    <span>Watermark Size</span>
                    <span className="wm-slider-value">{settings.scale}%</span>
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={80}
                    step={1}
                    className="wm-slider"
                    aria-label="Watermark size"
                    value={settings.scale}
                    onChange={(e) => updateSetting("scale", Number(e.target.value))}
                  />
                </label>

                <label className="wm-slider-field">
                  <span className="wm-slider-head">
                    <span>Opacity (See-Through)</span>
                    <span className="wm-slider-value">{settings.opacity}%</span>
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={1}
                    className="wm-slider"
                    aria-label="Watermark opacity"
                    value={settings.opacity}
                    onChange={(e) => updateSetting("opacity", Number(e.target.value))}
                  />
                </label>

                {settings.preset === "tile" ? (
                  <>
                    <label className="wm-slider-field">
                      <span className="wm-slider-head">
                        <span>Pattern Spacing</span>
                        <span className="wm-slider-value">{settings.tileSpacing}%</span>
                      </span>
                      <input
                        type="range"
                        min={10}
                        max={120}
                        step={1}
                        className="wm-slider"
                        aria-label="Pattern spacing"
                        value={settings.tileSpacing}
                        onChange={(e) => updateSetting("tileSpacing", Number(e.target.value))}
                      />
                    </label>

                    <label className="wm-slider-field">
                      <span className="wm-slider-head">
                        <span>Tilt Angle</span>
                        <span className="wm-slider-value">{settings.tileAngle}°</span>
                      </span>
                      <input
                        type="range"
                        min={-45}
                        max={45}
                        step={5}
                        className="wm-slider"
                        aria-label="Tilt angle"
                        value={settings.tileAngle}
                        onChange={(e) => updateSetting("tileAngle", Number(e.target.value))}
                      />
                    </label>
                  </>
                ) : null}
              </div>

              <div className="wm-format-row">
                <span style={{ fontSize: "0.84rem", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: "var(--space-1)" }}>
                  File Format
                  <Tooltip
                    variant="help"
                    content="Both PNG and WebP are 100% lossless with adjustable compression effort (0–6). PNG works everywhere; WebP produces smaller lossless files."
                  />
                </span>
                <div className="wm-pill-group" role="group" aria-label="Output format">
                  {(
                    [
                      { value: "image/png", label: "PNG" },
                      { value: "image/webp", label: "WebP" },
                    ] as Array<{ value: OutputFormat; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`wm-pill-btn ${settings.format === opt.value ? "active" : ""}`}
                      onClick={() => updateSetting("format", opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="wm-slider-field wm-compression-field">
                <span className="wm-slider-head">
                  <span>Lossless Compression</span>
                  <span className="wm-slider-value">
                    Level {compressionEstimate.level} · {compressionEstimate.levelLabel}
                  </span>
                </span>
                <input
                  type="range"
                  min={MIN_COMPRESSION_LEVEL}
                  max={MAX_COMPRESSION_LEVEL}
                  step={1}
                  className="wm-slider"
                  aria-label="Compression level"
                  value={settings.compressionLevel}
                  onChange={(e) => updateSetting("compressionLevel", Number(e.target.value))}
                />
                <span className="wm-compression-stats">
                  <span className="wm-compression-stat">
                    <span className="wm-compression-stat-label">Est. Time</span>
                    <span
                      className="wm-compression-stat-value"
                      aria-label="Estimated completion time"
                    >
                      {photos.length > 0
                        ? `${compressionEstimate.formattedTime} (${photos.length} ${photos.length === 1 ? "image" : "images"})`
                        : `${compressionEstimate.formattedTime} / 4K image`}
                    </span>
                  </span>
                  <span className="wm-compression-stat">
                    <span className="wm-compression-stat-label">Est. Size Reduction</span>
                    <span
                      className="wm-compression-stat-value"
                      aria-label="Estimated file size reduction"
                    >
                      {compressionEstimate.reductionPercent === 0
                        ? "0% (standard lossless PNG)"
                        : photos.length > 0
                          ? `-${compressionEstimate.reductionPercent}% (~${compressionEstimate.formattedSavedBytes} saved)`
                          : `-${compressionEstimate.reductionPercent}% vs standard PNG`}
                    </span>
                  </span>
                </span>
              </label>

              <div className="wm-export-box">
                <div className="wm-export-actions">
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    disabled={!canExport}
                    loading={exporting}
                    onClick={() => void handleDownloadAll()}
                  >
                    <Download size={16} />
                    {exportButtonLabel}
                  </Button>
                  {exporting ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="lg"
                      onClick={handleCancelExport}
                    >
                      <X size={16} />
                      Cancel
                    </Button>
                  ) : null}
                </div>

                {exporting && exportProgress.total > 1 ? (
                  <div className="wm-progress-track" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
                    <div className="wm-progress-fill" style={{ width: `${progressPct}%` }} />
                  </div>
                ) : null}

                {exportError ? (
                  <div className="wm-error-text" role="alert">
                    {exportError}
                  </div>
                ) : null}

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setPrefs((prev) => ({
                      ...prev,
                      settings: { ...DEFAULT_WATERMARK_SETTINGS },
                    }))
                  }
                >
                  Reset sliders to default
                </Button>
              </div>
            </section>
          </div>

          {/* Right column: Sticky live preview */}
          <div className="wm-preview-col">
            <WatermarkPreview
              photo={selectedPhoto}
              watermark={watermark}
              settings={settings}
              photoIndex={selectedPhotoIndex >= 0 ? selectedPhotoIndex : 0}
              photoCount={photos.length}
            />
          </div>
        </div>
      </main>

      {/* Media Library Popup: Watermark picker */}
      <MediaLibrary
        variant="popup"
        isOpen={wmPickerOpen}
        onOpenChange={setWmPickerOpen}
        connected={Boolean(user?.id)}
        userId={user?.id}
        role={userRole}
        allowedTypes={["image"]}
        modalTitle="Choose Your Watermark"
        onSelect={handleSelectWatermark}
        onItemDeleted={handleWatermarkDeleted}
      />

      {/* Media Library Popup: Target photo picker */}
      <MediaLibrary
        variant="popup"
        isOpen={photoPickerOpen}
        onOpenChange={setPhotoPickerOpen}
        connected={Boolean(user?.id)}
        userId={user?.id}
        role={userRole}
        allowedTypes={["image"]}
        modalTitle="Pick a Photo from Media Library"
        onSelect={handleSelectLibraryPhoto}
      />
    </div>
  );
}
