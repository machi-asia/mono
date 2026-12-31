"use client";

import { useRef, useState } from "react";
import { Download, FolderOpen, ImagePlus, Trash2, X } from "lucide-react";
import { Button } from "@mono/components";
import type { QueuedPhoto } from "@/lib/types";

export interface PhotoDropzoneProps {
  photos: QueuedPhoto[];
  selectedPhotoId: string | null;
  onAddFiles: (files: FileList | File[]) => void;
  onOpenLibrary: () => void;
  onSelectPhoto: (id: string) => void;
  onRemovePhoto: (id: string) => void;
  onClearAll: () => void;
  onDownloadSingle: (photo: QueuedPhoto) => void;
  canDownload: boolean;
}

export function PhotoDropzone({
  photos,
  selectedPhotoId,
  onAddFiles,
  onOpenLibrary,
  onSelectPhoto,
  onRemovePhoto,
  onClearAll,
  onDownloadSingle,
  canDownload,
}: PhotoDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="Choose photos from your device"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onAddFiles(e.target.files);
            e.target.value = "";
          }
        }}
      />

      <div
        role="button"
        tabIndex={0}
        className={`wm-dropzone ${dragging ? "dragging" : ""}`}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <ImagePlus size={26} className="wm-brand-icon" />
        <div className="wm-dropzone-title">
          {photos.length === 0 ? "Tap to add photos (or drag & drop)" : "Add more photos"}
        </div>
        <div className="wm-dropzone-sub">
          Works with 1 photo or many at once. Photos never leave your device.
        </div>
      </div>

      <div className="wm-photo-actions">
        <Button type="button" size="sm" variant="secondary" onClick={onOpenLibrary}>
          <FolderOpen size={14} /> Pick from Media Library
        </Button>

        {photos.length > 0 ? (
          <Button type="button" size="sm" variant="ghost" onClick={onClearAll}>
            <Trash2 size={14} /> Clear all ({photos.length})
          </Button>
        ) : null}
      </div>

      {photos.length > 0 ? (
        <div className="wm-queue-strip" role="list" aria-label="Selected photos queue">
          {photos.map((photo) => {
            const active = photo.id === selectedPhotoId;
            return (
              <div
                key={photo.id}
                role="listitem"
                className={`wm-queue-item ${active ? "active" : ""}`}
              >
                <button
                  type="button"
                  className="wm-queue-select"
                  aria-label={`Preview ${photo.name}`}
                  onClick={() => onSelectPhoto(photo.id)}
                >
                  <img
                    src={photo.previewUrl}
                    alt={photo.name}
                    className="wm-queue-thumb"
                  />
                </button>
                <div className="wm-queue-foot">
                  <span className="wm-queue-name" title={photo.name}>
                    {photo.name}
                  </span>
                  <span className="wm-queue-btns">
                    {canDownload ? (
                      <button
                        type="button"
                        className="wm-icon-btn"
                        title={`Download ${photo.name}`}
                        aria-label={`Download ${photo.name}`}
                        onClick={() => onDownloadSingle(photo)}
                      >
                        <Download size={12} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="wm-icon-btn"
                      title={`Remove ${photo.name}`}
                      aria-label={`Remove ${photo.name}`}
                      onClick={() => onRemovePhoto(photo.id)}
                    >
                      <X size={12} />
                    </button>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
