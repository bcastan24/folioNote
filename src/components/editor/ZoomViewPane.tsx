"use client";

import React, { useEffect, useRef } from "react";
import { ArrowLeft, ArrowRight, CornerDownLeft, X } from "lucide-react";
import { getBlob } from "@/lib/data/db";
import { renderPdfPageToCanvas } from "@/lib/data/pdfImport";
import type { Page, Stroke, ToolType } from "@/lib/data/types";
import {
  computeStrokeBbox,
  decimateStrokePoints,
  smoothStrokeRibbon,
  type RawStrokePoint,
} from "@/lib/wasm/inkEngine";

export interface ZoomBoxRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ZoomViewPaneProps {
  page: Page;
  strokes: Stroke[];
  region: ZoomBoxRegion;
  onChangeRegion: (next: ZoomBoxRegion) => void;
  activeTool: ToolType;
  colorHex: string;
  strokeWidth: number;
  onCommitStroke: (points: RawStrokePoint[], bbox: [number, number, number, number]) => void;
  onClose: () => void;
}

export function ZoomViewPane({
  page,
  strokes,
  region,
  onChangeRegion,
  activeTool,
  colorHex,
  strokeWidth,
  onCommitStroke,
  onClose,
}: ZoomViewPaneProps) {
  const bgCanvasRef = useRef<HTMLCanvasElement>(null);
  const activeCanvasRef = useRef<HTMLCanvasElement>(null);
  const pdfSnapshotRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const pointsRef = useRef<RawStrokePoint[]>([]);

  // Render underlying PDF snapshot once per page
  useEffect(() => {
    let cancelled = false;
    if (!page.pdfAssetKey || !page.pdfPageNumber) {
      pdfSnapshotRef.current = null;
      return;
    }
    (async () => {
      const blob = await getBlob(page.pdfAssetKey!);
      if (!blob || cancelled) return;
      const off = document.createElement("canvas");
      await renderPdfPageToCanvas(blob, page.pdfPageNumber!, off, page.width, page.pdfAssetKey!, 2);
      if (!cancelled) {
        pdfSnapshotRef.current = off;
        drawZoomBackground();
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.id, page.pdfAssetKey, page.pdfPageNumber]);

  const drawZoomBackground = () => {
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = page.paperColorHex;
    ctx.fillRect(0, 0, w, h);

    const scaleX = w / region.w;
    const scaleY = h / region.h;

    if (pdfSnapshotRef.current) {
      const src = pdfSnapshotRef.current;
      const sx = (region.x / page.width) * src.width;
      const sy = (region.y / page.height) * src.height;
      const sw = (region.w / page.width) * src.width;
      const sh = (region.h / page.height) * src.height;
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
    } else if (page.pattern !== "blank") {
      ctx.save();
      ctx.scale(scaleX, scaleY);
      ctx.translate(-region.x, -region.y);
      ctx.strokeStyle = "#e2e6ef";
      ctx.fillStyle = "#c7cdd9";
      ctx.lineWidth = 1;
      const step = 28;
      if (page.pattern === "ruled") {
        for (let y = step; y < page.height; y += step) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(page.width, y);
          ctx.stroke();
        }
      } else if (page.pattern === "grid") {
        for (let y = step; y < page.height; y += step) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(page.width, y);
          ctx.stroke();
        }
        for (let x = step; x < page.width; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, page.height);
          ctx.stroke();
        }
      } else if (page.pattern === "dot") {
        for (let y = step; y < page.height; y += step) {
          for (let x = step; x < page.width; x += step) {
            ctx.beginPath();
            ctx.arc(x, y, 1.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }

    // Auto-advance margin guide at 78% width
    ctx.save();
    ctx.fillStyle = "rgba(59, 91, 219, 0.06)";
    ctx.fillRect(w * 0.78, 0, w * 0.22, h);
    ctx.strokeStyle = "rgba(59, 91, 219, 0.35)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(w * 0.78, 0);
    ctx.lineTo(w * 0.78, h);
    ctx.stroke();
    ctx.restore();

    // Render existing strokes inside region
    ctx.save();
    ctx.scale(scaleX, scaleY);
    ctx.translate(-region.x, -region.y);
    for (const s of strokes) {
      if (
        s.bbox[2] < region.x ||
        s.bbox[0] > region.x + region.w ||
        s.bbox[3] < region.y ||
        s.bbox[1] > region.y + region.h
      ) {
        continue;
      }
      ctx.save();
      ctx.globalAlpha = s.toolType === "highlighter" ? 0.35 : 1;
      ctx.fillStyle = s.colorHex;
      const ribbon = smoothStrokeRibbon(
        s.points,
        s.width,
        s.toolType === "calligraphy" ? "calligraphy" : "round"
      );
      const pairCount = ribbon.length / 4;
      if (pairCount >= 2) {
        ctx.beginPath();
        ctx.moveTo(ribbon[0], ribbon[1]);
        for (let i = 1; i < pairCount; i++) {
          ctx.lineTo(ribbon[i * 4], ribbon[i * 4 + 1]);
        }
        for (let i = pairCount - 1; i >= 0; i--) {
          ctx.lineTo(ribbon[i * 4 + 2], ribbon[i * 4 + 3]);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  };

  useEffect(() => {
    drawZoomBackground();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, strokes, region]);

  const drawActiveStroke = () => {
    const canvas = activeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const pts = pointsRef.current;
    if (pts.length === 0) return;

    const scaleX = canvas.width / region.w;
    const scaleY = canvas.height / region.h;
    ctx.save();
    ctx.scale(scaleX, scaleY);
    ctx.translate(-region.x, -region.y);
    ctx.globalAlpha = activeTool === "highlighter" ? 0.35 : 1;
    ctx.fillStyle = colorHex;
    const ribbon = smoothStrokeRibbon(
      pts,
      strokeWidth,
      activeTool === "calligraphy" ? "calligraphy" : "round"
    );
    const pairCount = ribbon.length / 4;
    if (pairCount >= 2) {
      ctx.beginPath();
      ctx.moveTo(ribbon[0], ribbon[1]);
      for (let i = 1; i < pairCount; i++) {
        ctx.lineTo(ribbon[i * 4], ribbon[i * 4 + 1]);
      }
      for (let i = pairCount - 1; i >= 0; i--) {
        ctx.lineTo(ribbon[i * 4 + 2], ribbon[i * 4 + 3]);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, strokeWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  const toPagePoint = (e: React.PointerEvent<HTMLCanvasElement>): RawStrokePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return {
      x: region.x + nx * region.w,
      y: region.y + ny * region.h,
      pressure: e.pressure && e.pressure > 0 ? e.pressure : 0.5,
      tiltX: e.tiltX || 0,
    };
  };

  const advanceRight = () => {
    const stepX = Math.round(region.w * 0.65);
    if (region.x + region.w + 40 < page.width) {
      onChangeRegion({
        ...region,
        x: Math.min(page.width - region.w, region.x + stepX),
      });
    } else {
      onChangeRegion({
        ...region,
        x: 40,
        y: Math.min(page.height - region.h, region.y + Math.round(region.h * 0.72)),
      });
    }
  };

  const stepBack = () => {
    const stepX = Math.round(region.w * 0.65);
    if (region.x > 40) {
      onChangeRegion({ ...region, x: Math.max(20, region.x - stepX) });
    } else {
      onChangeRegion({
        ...region,
        x: 40,
        y: Math.max(20, region.y - Math.round(region.h * 0.72)),
      });
    }
  };

  const nextLine = () => {
    onChangeRegion({
      ...region,
      x: 40,
      y: Math.min(page.height - region.h, region.y + Math.round(region.h * 0.72)),
    });
  };

  return (
    <section
      aria-label="Zoom View precision writing box"
      className="animate-sheet-in z-30 border-t border-border bg-surface-elevated px-3 py-2 shadow-pop"
    >
      <div className="mx-auto max-w-[816px] space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-text">
            Zoom View · Page {page.pageIndex + 1}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={stepBack}
              aria-label="Zoom box left"
              className="rounded-sm border border-border bg-bg px-2 py-1 text-text-muted hover:bg-surface-hover hover:text-text"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={advanceRight}
              aria-label="Zoom box right"
              className="rounded-sm border border-border bg-bg px-2 py-1 text-text-muted hover:bg-surface-hover hover:text-text"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={nextLine}
              aria-label="Next line"
              className="inline-flex items-center gap-1 rounded-sm border border-border bg-bg px-2 py-1 text-text-muted hover:bg-surface-hover hover:text-text"
            >
              <CornerDownLeft className="h-3.5 w-3.5" />
              <span>Line</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Zoom View"
              className="rounded-sm p-1 text-text-muted hover:bg-surface-hover hover:text-danger"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="relative h-40 w-full overflow-hidden rounded-md border border-accent/60 shadow-card">
          <canvas
            ref={bgCanvasRef}
            width={760}
            height={220}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />
          <canvas
            ref={activeCanvasRef}
            width={760}
            height={220}
            onPointerDown={(e) => {
              if (e.pointerType !== "pen" && activeTool === "hand") return;
              drawingRef.current = true;
              pointerIdRef.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              pointsRef.current = [toPagePoint(e)];
              drawActiveStroke();
            }}
            onPointerMove={(e) => {
              if (!drawingRef.current || pointerIdRef.current !== e.pointerId) return;
              const evts =
                typeof e.nativeEvent.getCoalescedEvents === "function"
                  ? e.nativeEvent.getCoalescedEvents()
                  : null;
              const list = evts && evts.length > 0 ? evts : [e.nativeEvent];
              const rect = e.currentTarget.getBoundingClientRect();
              for (const ce of list) {
                const nx = Math.max(0, Math.min(1, (ce.clientX - rect.left) / rect.width));
                const ny = Math.max(0, Math.min(1, (ce.clientY - rect.top) / rect.height));
                pointsRef.current.push({
                  x: region.x + nx * region.w,
                  y: region.y + ny * region.h,
                  pressure: ce.pressure && ce.pressure > 0 ? ce.pressure : 0.5,
                  tiltX: ce.tiltX || 0,
                });
              }
              drawActiveStroke();
            }}
            onPointerUp={(e) => {
              if (!drawingRef.current || pointerIdRef.current !== e.pointerId) return;
              drawingRef.current = false;
              pointerIdRef.current = null;
              const pts = decimateStrokePoints(pointsRef.current, 1.0);
              pointsRef.current = [];
              drawActiveStroke();
              if (pts.length > 0) {
                onCommitStroke(pts, computeStrokeBbox(pts));
                const last = pts[pts.length - 1];
                if (last.x >= region.x + region.w * 0.78) {
                  advanceRight();
                }
              }
            }}
            className="absolute inset-0 h-full w-full touch-none cursor-crosshair"
          />
        </div>
      </div>
    </section>
  );
}
