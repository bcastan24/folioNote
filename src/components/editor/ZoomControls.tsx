"use client";

import React from "react";
import { Maximize, Minus, Plus, ScanSearch } from "lucide-react";

export interface ZoomControlsProps {
  zoomScale: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFitWidth: () => void;
  zoomViewOpen: boolean;
  onToggleZoomView: () => void;
}

export function ZoomControls({
  zoomScale,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFitWidth,
  zoomViewOpen,
  onToggleZoomView,
}: ZoomControlsProps) {
  const pct = Math.round(zoomScale * 100);
  return (
    <div
      role="group"
      aria-label="Zoom controls"
      className="inline-flex items-center gap-0.5 rounded-pill border border-border bg-surface-elevated/95 px-1.5 py-1 text-xs shadow-pop backdrop-blur-md"
    >
      <button
        type="button"
        onClick={onZoomOut}
        disabled={zoomScale <= 0.5}
        aria-label="Zoom out"
        title="Zoom out"
        className="flex h-7 w-7 items-center justify-center rounded-pill text-text-muted hover:bg-surface-hover hover:text-text disabled:opacity-40"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onResetZoom}
        aria-label={`Reset zoom from ${pct}% to 100%`}
        title="Reset zoom to 100%"
        className="min-w-[44px] rounded-pill px-1.5 py-1 font-mono font-medium text-text hover:bg-surface-hover"
      >
        {pct}%
      </button>
      <button
        type="button"
        onClick={onZoomIn}
        disabled={zoomScale >= 4}
        aria-label="Zoom in"
        title="Zoom in"
        className="flex h-7 w-7 items-center justify-center rounded-pill text-text-muted hover:bg-surface-hover hover:text-text disabled:opacity-40"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
      <div className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
      <button
        type="button"
        onClick={onFitWidth}
        aria-label="Fit page width"
        title="Fit to screen width"
        className="flex h-7 items-center gap-1 rounded-pill px-2 text-text-muted hover:bg-surface-hover hover:text-text"
      >
        <Maximize className="h-3 w-3" />
        <span className="hidden sm:inline">Fit</span>
      </button>
      <button
        type="button"
        onClick={onToggleZoomView}
        aria-pressed={zoomViewOpen}
        aria-label="Toggle Zoom View precision box"
        title="Zoom View precision writing box"
        className={[
          "flex h-7 items-center gap-1 rounded-pill px-2 transition-colors",
          zoomViewOpen
            ? "bg-accent text-on-accent"
            : "text-text-muted hover:bg-surface-hover hover:text-text",
        ].join(" ")}
      >
        <ScanSearch className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Zoom Box</span>
      </button>
    </div>
  );
}
