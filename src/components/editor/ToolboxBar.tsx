"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Eraser,
  Feather,
  Hand,
  Highlighter,
  Lasso,
  Pencil,
  PenTool,
  Plus,
  Pointer,
  Ruler,
  SquareDashedBottom,
  Type,
} from "lucide-react";
import type { EraserMode, StrokeStyle, ToolType } from "@/lib/data/types";

export const PALETTE_48 = [
  "#14171c", "#374151", "#6b7280", "#9ca3af", "#d1d5db", "#ffffff",
  "#991b1b", "#dc2626", "#ef4444", "#f87171", "#fca5a5", "#fee2e2",
  "#9a3412", "#ea580c", "#f97316", "#fb923c", "#fdba74", "#ffedd5",
  "#854d0e", "#ca8a04", "#eab308", "#facc15", "#fde047", "#fef9c3",
  "#166534", "#16a34a", "#22c55e", "#4ade80", "#86efac", "#dcfce7",
  "#0e7490", "#0891b2", "#06b6d4", "#22d3ee", "#67e8f9", "#cffafe",
  "#1e40af", "#2b59e6", "#3b82f6", "#60a5fa", "#93c5fd", "#dbeafe",
  "#5b21b6", "#7c3aed", "#8b5cf6", "#a78bfa", "#c4b5fd", "#ede9fe",
];

export interface ToolboxBarProps {
  activeTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
  colorHex: string;
  onChangeColor: (hex: string) => void;
  strokeWidth: number;
  onChangeWidth: (w: number) => void;
  strokeStyle: StrokeStyle;
  onChangeStrokeStyle: (s: StrokeStyle) => void;
  shapeSnapEnabled: boolean;
  onToggleShapeSnap: () => void;
  eraserMode: EraserMode;
  onChangeEraserMode: (m: EraserMode) => void;
  autoDeselectEraser: boolean;
  onToggleAutoDeselectEraser: () => void;
  tapeWidth: number;
  onChangeTapeWidth: (w: number) => void;
  rulerOpen: boolean;
  onToggleRuler: () => void;
  onOpenInsert: () => void;
  focusMode: boolean;
}

const TOOLS: Array<{ id: ToolType; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "hand", label: "Hand / Audio Jump", icon: Hand },
  { id: "pen", label: "Pen", icon: PenTool },
  { id: "calligraphy", label: "Calligraphy", icon: Feather },
  { id: "pencil", label: "Pencil", icon: Pencil },
  { id: "highlighter", label: "Highlighter", icon: Highlighter },
  { id: "eraser", label: "Eraser", icon: Eraser },
  { id: "lasso", label: "Lasso", icon: Lasso },
  { id: "text", label: "Text", icon: Type },
  { id: "tape", label: "Tape", icon: SquareDashedBottom },
  { id: "laser", label: "Laser Pointer", icon: Pointer },
];

export function ToolboxBar({
  activeTool,
  onSelectTool,
  colorHex,
  onChangeColor,
  strokeWidth,
  onChangeWidth,
  strokeStyle,
  onChangeStrokeStyle,
  shapeSnapEnabled,
  onToggleShapeSnap,
  eraserMode,
  onChangeEraserMode,
  autoDeselectEraser,
  onToggleAutoDeselectEraser,
  tapeWidth,
  onChangeTapeWidth,
  rulerOpen,
  onToggleRuler,
  onOpenInsert,
  focusMode,
}: ToolboxBarProps) {
  const [trayOpen, setTrayOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!trayOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setTrayOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTrayOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [trayOpen]);

  const handleToolClick = (id: ToolType) => {
    if (
      activeTool === id &&
      ["pen", "calligraphy", "pencil", "highlighter", "eraser", "tape"].includes(id)
    ) {
      setTrayOpen((prev) => !prev);
    } else {
      onSelectTool(id);
      setTrayOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative flex justify-center px-2 py-1.5">
      <div
        role="toolbar"
        aria-label="Note tools"
        className="flex max-w-full items-center gap-1 overflow-x-auto rounded-pill border border-border bg-surface-elevated px-2 py-1 shadow-pop"
      >
        {TOOLS.map(({ id, label, icon: Icon }) => {
          const active = activeTool === id;
          return (
            <button
              key={id}
              type="button"
              aria-label={label}
              aria-pressed={active}
              title={label}
              onClick={() => handleToolClick(id)}
              className={[
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-pill transition-all duration-fast ease-ease active:scale-90",
                active
                  ? "bg-accent text-on-accent shadow-card scale-105"
                  : "text-text-muted hover:bg-surface-hover hover:text-text",
              ].join(" ")}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}

        {!focusMode && (
          <>
            <div className="mx-1 h-5 w-px bg-border shrink-0" />
            <button
              type="button"
              aria-label="Toggle ruler"
              aria-pressed={rulerOpen}
              title="Ruler"
              onClick={onToggleRuler}
              className={[
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-pill transition-colors",
                rulerOpen
                  ? "bg-accent-soft text-accent"
                  : "text-text-muted hover:bg-surface-hover hover:text-text",
              ].join(" ")}
            >
              <Ruler className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Tool style and color"
              onClick={() => setTrayOpen((p) => !p)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-pill border border-border hover:bg-surface-hover"
            >
              <span
                className="h-4 w-4 rounded-full border border-border"
                style={{ backgroundColor: colorHex }}
              />
            </button>
            <button
              type="button"
              aria-label="Insert media or PDF"
              onClick={onOpenInsert}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-pill text-text-muted hover:bg-surface-hover hover:text-text"
            >
              <Plus className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {/* S05 Style & Color Tray */}
      {trayOpen && (
        <div
          role="dialog"
          aria-label="Tool style settings"
          className="animate-pop-in absolute top-14 z-30 w-72 rounded-lg border border-border bg-surface-elevated p-3 shadow-pop space-y-3"
        >
          {activeTool === "eraser" ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-text">Eraser Mode</p>
                <div className="grid grid-cols-2 gap-2">
                  {(["whole", "partial"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onChangeEraserMode(mode)}
                      className={[
                        "rounded-md border px-3 py-1.5 text-xs font-medium capitalize",
                        eraserMode === mode
                          ? "border-accent bg-accent-soft text-accent"
                          : "border-border text-text-muted hover:bg-surface-hover",
                      ].join(" ")}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center justify-between text-xs text-text cursor-pointer border-t border-border pt-2">
                <span>Auto-deselect after erase</span>
                <input
                  type="checkbox"
                  checked={autoDeselectEraser}
                  onChange={onToggleAutoDeselectEraser}
                />
              </label>
            </div>
          ) : activeTool === "tape" ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-text">Tape Size ({tapeWidth}px)</p>
              <div className="flex gap-2">
                {[100, 180, 260].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onChangeTapeWidth(w)}
                    className={[
                      "flex-1 rounded-md border py-1 text-xs font-medium",
                      tapeWidth === w
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-border text-text-muted",
                    ].join(" ")}
                  >
                    {w === 100 ? "S" : w === 180 ? "M" : "L"}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between text-xs font-medium text-text mb-1">
                  <span>Stroke Width</span>
                  <span>{strokeWidth}px</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={24}
                  value={strokeWidth}
                  onChange={(e) => onChangeWidth(Number(e.target.value))}
                  aria-label="Stroke width"
                  className="w-full accent-accent"
                />
              </div>

              <div>
                <p className="text-xs font-medium text-text mb-1.5">Line Style</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["solid", "dashed", "dotted"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onChangeStrokeStyle(st)}
                      className={[
                        "rounded-md border py-1 text-xs font-medium capitalize",
                        strokeStyle === st
                          ? "border-accent bg-accent-soft text-accent"
                          : "border-border text-text-muted hover:bg-surface-hover",
                      ].join(" ")}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between text-xs text-text cursor-pointer">
                <span>Hold-to-snap shapes</span>
                <input
                  type="checkbox"
                  checked={shapeSnapEnabled}
                  onChange={onToggleShapeSnap}
                />
              </label>

              <div>
                <p className="text-xs font-medium text-text mb-1.5">48 Custom Colors</p>
                <div className="grid grid-cols-6 gap-1.5">
                  {PALETTE_48.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Color ${hex}`}
                      aria-checked={colorHex === hex}
                      onClick={() => onChangeColor(hex)}
                      className={[
                        "h-6 w-6 rounded-full border",
                        colorHex === hex ? "ring-2 ring-accent ring-offset-1 border-text" : "border-border",
                      ].join(" ")}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
