"use client";

import React, { useRef } from "react";
import { RotateCcw, RotateCw, X } from "lucide-react";

export interface RulerState {
  rx: number;
  ry: number;
  angleDeg: number;
}

export interface RulerOverlayProps {
  ruler: RulerState;
  pageWidth: number;
  pageHeight: number;
  units: "metric" | "imperial";
  onChange: (next: RulerState) => void;
  onClose: () => void;
}

export function RulerOverlay({
  ruler,
  pageWidth,
  pageHeight,
  units,
  onChange,
  onClose,
}: RulerOverlayProps) {
  const dragRef = useRef<{
    mode: "move" | "rotate";
    startX: number;
    startY: number;
    origRx: number;
    origRy: number;
    origAngle: number;
  } | null>(null);

  const ticks = units === "metric" ? 24 : 16;

  return (
    <div
      role="region"
      aria-label="Ruler overlay"
      style={{
        left: `${(ruler.rx / pageWidth) * 100}%`,
        top: `${(ruler.ry / pageHeight) * 100}%`,
        width: `${(420 / pageWidth) * 100}%`,
        transform: `translate(-50%, -50%) rotate(${ruler.angleDeg}deg)`,
      }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        dragRef.current = {
          mode: "move",
          startX: e.clientX,
          startY: e.clientY,
          origRx: ruler.rx,
          origRy: ruler.ry,
          origAngle: ruler.angleDeg,
        };
      }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        if (!d) return;
        const parent = e.currentTarget.parentElement;
        if (!parent) return;
        const rect = parent.getBoundingClientRect();
        const scaleX = pageWidth / rect.width;
        const scaleY = pageHeight / rect.height;
        if (d.mode === "move") {
          onChange({
            ...ruler,
            rx: Math.max(40, Math.min(pageWidth - 40, d.origRx + (e.clientX - d.startX) * scaleX)),
            ry: Math.max(40, Math.min(pageHeight - 40, d.origRy + (e.clientY - d.startY) * scaleY)),
          });
        } else {
          const cx = rect.left + (ruler.rx / pageWidth) * rect.width;
          const cy = rect.top + (ruler.ry / pageHeight) * rect.height;
          const deg = Math.round((Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI);
          onChange({ ...ruler, angleDeg: ((deg % 360) + 360) % 360 });
        }
      }}
      onPointerUp={() => {
        dragRef.current = null;
      }}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
      className="absolute z-20 flex h-12 select-none touch-none cursor-grab active:cursor-grabbing flex-col justify-between rounded-sm border border-accent/60 bg-surface-elevated/90 px-2 py-1 shadow-pop backdrop-blur-sm"
    >
      {/* Top ruler ticks */}
      <div className="flex w-full items-start justify-between border-b border-border/60 pb-0.5">
        {Array.from({ length: ticks + 1 }).map((_, idx) => (
          <div
            key={idx}
            className={[
              "w-px bg-text-muted",
              idx % 4 === 0 ? "h-2.5 bg-text" : "h-1.5 opacity-60",
            ].join(" ")}
          />
        ))}
      </div>

      {/* Center readout & angle controls */}
      <div className="flex items-center justify-between gap-1 text-[11px]">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label="Rotate ruler -15 degrees"
            onClick={() => onChange({ ...ruler, angleDeg: (ruler.angleDeg + 345) % 360 })}
            className="rounded-sm p-0.5 text-text-muted hover:bg-surface-hover hover:text-text"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <button
            type="button"
            aria-label="Rotate ruler +15 degrees"
            onClick={() => onChange({ ...ruler, angleDeg: (ruler.angleDeg + 15) % 360 })}
            className="rounded-sm p-0.5 text-text-muted hover:bg-surface-hover hover:text-text"
          >
            <RotateCw className="h-3 w-3" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onChange({ ...ruler, angleDeg: 0 })}
          title="Snap to 0°"
          className="rounded-sm px-1.5 font-mono font-semibold text-accent hover:bg-accent-soft"
        >
          {Math.round(ruler.angleDeg)}° · {units === "metric" ? "cm" : "in"}
        </button>

        <div className="flex items-center gap-1">
          <span
            role="slider"
            aria-label="Drag to rotate ruler"
            aria-valuenow={Math.round(ruler.angleDeg)}
            aria-valuemin={0}
            aria-valuemax={359}
            tabIndex={0}
            onPointerDown={(e) => {
              e.stopPropagation();
              dragRef.current = {
                mode: "rotate",
                startX: e.clientX,
                startY: e.clientY,
                origRx: ruler.rx,
                origRy: ruler.ry,
                origAngle: ruler.angleDeg,
              };
            }}
            className="h-3.5 w-3.5 cursor-ew-resize rounded-full border border-accent bg-accent-soft"
            title="Drag to rotate"
          />
          <button
            type="button"
            aria-label="Close ruler"
            onClick={onClose}
            className="rounded-sm p-0.5 text-text-muted hover:bg-surface-hover hover:text-danger"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
