"use client";

import React, { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import {
  deleteMediaObject,
  deleteStroke,
  deleteTapeMask,
  deleteTextBox,
  getBlob,
  saveMediaObject,
  saveStroke,
  saveTapeMask,
  saveTextBox,
  uuid,
} from "@/lib/data/db";
import { renderPdfPageToCanvas } from "@/lib/data/pdfImport";
import type {
  EraserMode,
  MediaObject,
  Page,
  Stroke,
  StrokeStyle,
  TapeMask,
  TextBox,
  ToolType,
} from "@/lib/data/types";
import {
  computeStrokeBbox,
  decimateStrokePoints,
  detectAndSnapShape,
  hitTestStroke,
  pointInLassoPolygon,
  smoothStrokeRibbon,
  snapPointToRuler,
  splitStrokeAtEraser,
  type RawStrokePoint,
} from "@/lib/wasm/inkEngine";
import { RulerOverlay, type RulerState } from "@/components/editor/RulerOverlay";
import type { ZoomBoxRegion } from "@/components/editor/ZoomViewPane";

export interface PageCanvasProps {
  page: Page;
  strokes: Stroke[];
  textBoxes: TextBox[];
  mediaObjects: MediaObject[];
  tapeMasks: TapeMask[];
  activeTool: ToolType;
  colorHex: string;
  strokeWidth: number;
  strokeStyle?: StrokeStyle;
  shapeSnapEnabled?: boolean;
  eraserMode: EraserMode;
  autoDeselectEraser?: boolean;
  onAutoDeselectEraser?: () => void;
  tapeWidth: number;
  zoomScale?: number;
  isRecording: boolean;
  recordingStartPerfMs: number | null;
  activeRecordingId: string | null;
  playbackMs: number | null;
  selectedStrokeIds: Set<string>;
  onSelectStrokes: (ids: Set<string>, pageId: string) => void;
  onJumpAudio: (recordingId: string, timestampMs: number) => void;
  onDataChange: () => void;
  onStrokeAdded?: (stroke: Stroke) => void;
  onStrokeRemoved?: (strokeId: string) => void;
  onRegisterUndo: (entry: { undo: () => Promise<void>; redo: () => Promise<void> }) => void;
  onTwoFingerTap?: () => void;
  onThreeFingerTap?: () => void;
  onFourFingerTap?: () => void;
  applePencilOnly?: boolean;
  oneFingerScrollWithStylus?: boolean;
  onPenDetected?: () => void;
  ruler?: RulerState | null;
  rulerUnits?: "metric" | "imperial";
  onRulerChange?: (next: RulerState) => void;
  onCloseRuler?: () => void;
  zoomBoxRegion?: ZoomBoxRegion | null;
  onSelectZoomBoxPoint?: (x: number, y: number) => void;
}

const DRAWING_TOOLS = new Set<ToolType>([
  "pen",
  "calligraphy",
  "pencil",
  "highlighter",
  "eraser",
  "lasso",
  "laser",
]);

export function PageCanvas({
  page,
  strokes,
  textBoxes,
  mediaObjects,
  tapeMasks,
  activeTool,
  colorHex,
  strokeWidth,
  strokeStyle = "solid",
  shapeSnapEnabled = false,
  eraserMode,
  autoDeselectEraser = false,
  onAutoDeselectEraser,
  tapeWidth,
  zoomScale = 1,
  isRecording,
  recordingStartPerfMs,
  activeRecordingId,
  playbackMs,
  selectedStrokeIds,
  onSelectStrokes,
  onJumpAudio,
  onDataChange,
  onStrokeAdded,
  onStrokeRemoved,
  onRegisterUndo,
  onTwoFingerTap,
  onThreeFingerTap,
  onFourFingerTap,
  applePencilOnly = false,
  oneFingerScrollWithStylus = true,
  onPenDetected,
  ruler = null,
  rulerUnits = "metric",
  onRulerChange,
  onCloseRuler,
  zoomBoxRegion = null,
  onSelectZoomBoxPoint,
}: PageCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement>(null);
  const activeCanvasRef = useRef<HTMLCanvasElement>(null);
  const ribbonCacheRef = useRef<Map<string, { key: string; ribbon: Float32Array }>>(new Map());

  const [isNearViewport, setIsNearViewport] = useState(true);

  const drawingRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const activePointerTypeRef = useRef<string | null>(null);
  const activeTouchCountRef = useRef<number>(0);
  const suppressStrokeRef = useRef(false);
  const strokeRectRef = useRef<DOMRect | null>(null);
  const rafScheduledRef = useRef<number | null>(null);
  const winCleanupRef = useRef<(() => void) | null>(null);
  const erasedInDragRef = useRef<Set<string>>(new Set());
  const shapeSnapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const touchGestureRef = useRef<{
    maxTouches: number;
    startTime: number;
    moved: boolean;
    startX: number;
    startY: number;
  } | null>(null);

  const draggingSelectionRef = useRef(false);
  const resizingSelectionRef = useRef<{
    anchorX: number;
    anchorY: number;
    origW: number;
    origH: number;
    scaleX: number;
    scaleY: number;
  } | null>(null);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragDeltaRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const currentPointsRef = useRef<RawStrokePoint[]>([]);
  const lassoPolyRef = useRef<Array<{ x: number; y: number }>>([]);
  const laserPointsRef = useRef<Array<{ x: number; y: number; t: number }>>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [draggingMedia, setDraggingMedia] = useState<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    dx: number;
    dy: number;
  } | null>(null);

  // Latest prop refs for non-passive native listeners
  const gestureCallbacksRef = useRef({
    onTwoFingerTap,
    onThreeFingerTap,
    onFourFingerTap,
  });
  gestureCallbacksRef.current = { onTwoFingerTap, onThreeFingerTap, onFourFingerTap };

  const renderDpr =
    Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2) *
    (zoomScale > 1.5 ? 1.5 : 1);

  // Viewport virtualization for large multi-page PDFs
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setIsNearViewport(entry.isIntersecting);
        }
      },
      { rootMargin: "700px 0px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Render PDF background with cached document proxy & zoom DPR scaling
  useEffect(() => {
    let cancelled = false;
    const canvas = pdfCanvasRef.current;
    if (!page.pdfAssetKey || !page.pdfPageNumber || !canvas) return;

    if (!isNearViewport) {
      canvas.width = 0;
      canvas.height = 0;
      return;
    }

    const timer = setTimeout(async () => {
      const blob = await getBlob(page.pdfAssetKey!);
      if (!blob || cancelled || !pdfCanvasRef.current) return;
      const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
      const targetScale = Math.min(dpr * Math.max(1, zoomScale), 3);
      await renderPdfPageToCanvas(
        blob,
        page.pdfPageNumber!,
        pdfCanvasRef.current,
        page.width,
        page.pdfAssetKey!,
        targetScale
      );
    }, zoomScale === 1 ? 0 : 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [page.pdfAssetKey, page.pdfPageNumber, page.width, zoomScale, isNearViewport]);

  const getSelectionBbox = (): [number, number, number, number] | null => {
    const selected = strokes.filter((s) => selectedStrokeIds.has(s.id));
    if (selected.length === 0) return null;
    let minX = selected[0].bbox[0];
    let minY = selected[0].bbox[1];
    let maxX = selected[0].bbox[2];
    let maxY = selected[0].bbox[3];
    for (let i = 1; i < selected.length; i++) {
      minX = Math.min(minX, selected[i].bbox[0]);
      minY = Math.min(minY, selected[i].bbox[1]);
      maxX = Math.max(maxX, selected[i].bbox[2]);
      maxY = Math.max(maxY, selected[i].bbox[3]);
    }
    return [minX - 8, minY - 8, maxX + 8, maxY + 8];
  };

  const drawStyledStroke = (
    ctx: CanvasRenderingContext2D,
    points: RawStrokePoint[],
    width: number,
    color: string,
    style: StrokeStyle,
    toolType: Stroke["toolType"],
    alpha: number,
    cachedRibbon?: Float32Array
  ) => {
    if (points.length === 0) return;
    ctx.save();
    ctx.globalAlpha = alpha;

    if (style === "dashed" || style === "dotted") {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.setLineDash(style === "dashed" ? [width * 3, width * 2] : [1, width * 2.2]);
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }

    const ribbon =
      cachedRibbon ??
      smoothStrokeRibbon(points, width, toolType === "calligraphy" ? "calligraphy" : "round");
    ctx.fillStyle = color;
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
      ctx.arc(points[0].x, points[0].y, width / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  const redrawSavedInk = () => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(renderDpr, 0, 0, renderDpr, 0, 0);
    ctx.clearRect(0, 0, page.width, page.height);

    const isTransformingSelection =
      draggingSelectionRef.current || resizingSelectionRef.current !== null;

    for (const s of strokes) {
      const isSelected = selectedStrokeIds.has(s.id);
      if (isSelected && isTransformingSelection) continue;

      let alpha = s.toolType === "highlighter" ? 0.35 : 1;
      if (playbackMs !== null && s.audioTimestampMs !== null) {
        alpha = s.audioTimestampMs <= playbackMs ? alpha : alpha * 0.22;
      }

      let cachedRibbon: Float32Array | undefined;
      if (s.style === "solid" || !s.style) {
        const cacheKey = `${s.updatedAt}:${s.width}:${s.toolType}`;
        let cached = ribbonCacheRef.current.get(s.id);
        if (!cached || cached.key !== cacheKey) {
          const ribbon = smoothStrokeRibbon(
            s.points,
            s.width,
            s.toolType === "calligraphy" ? "calligraphy" : "round"
          );
          cached = { key: cacheKey, ribbon };
          ribbonCacheRef.current.set(s.id, cached);
        }
        cachedRibbon = cached.ribbon;
      }
      drawStyledStroke(
        ctx,
        s.points,
        s.width,
        s.colorHex,
        s.style || "solid",
        s.toolType,
        alpha,
        cachedRibbon
      );
    }

    if (!isTransformingSelection) {
      const selBox = getSelectionBbox();
      if (selBox) {
        const [x, y, bx1, by1] = selBox;
        const w = bx1 - x;
        const h = by1 - y;
        ctx.save();
        ctx.fillStyle = "rgba(59, 91, 219, 0.06)";
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = "#3b5bdb";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(x, y, w, h);
        ctx.setLineDash([]);
        ctx.fillStyle = "#ffffff";
        for (const [cx, cy] of [
          [x, y],
          [x + w, y],
          [x, y + h],
          [x + w, y + h],
        ]) {
          ctx.fillRect(cx - 3.5, cy - 3.5, 7, 7);
          ctx.strokeRect(cx - 3.5, cy - 3.5, 7, 7);
        }
        ctx.restore();
      }
    }
  };

  const redrawActiveLayer = () => {
    const canvas = activeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(renderDpr, 0, 0, renderDpr, 0, 0);
    ctx.clearRect(0, 0, page.width, page.height);

    const { dx: dragDx, dy: dragDy } = draggingSelectionRef.current
      ? dragDeltaRef.current
      : { dx: 0, dy: 0 };
    const resize = resizingSelectionRef.current;

    if (resize || dragDx !== 0 || dragDy !== 0) {
      const transformPoint = (p: RawStrokePoint): RawStrokePoint => {
        if (resize) {
          return {
            ...p,
            x: resize.anchorX + (p.x - resize.anchorX) * resize.scaleX,
            y: resize.anchorY + (p.y - resize.anchorY) * resize.scaleY,
          };
        }
        return { ...p, x: p.x + dragDx, y: p.y + dragDy };
      };

      for (const s of strokes) {
        if (!selectedStrokeIds.has(s.id)) continue;
        const alpha = s.toolType === "highlighter" ? 0.35 : 1;
        drawStyledStroke(
          ctx,
          s.points.map(transformPoint),
          s.width,
          s.colorHex,
          s.style || "solid",
          s.toolType,
          alpha
        );
      }

      const selBox = getSelectionBbox();
      if (selBox) {
        const [bx0, by0, bx1, by1] = selBox;
        const p0 = transformPoint({ x: bx0, y: by0, pressure: 0.5, tiltX: 0 });
        const p1 = transformPoint({ x: bx1, y: by1, pressure: 0.5, tiltX: 0 });
        const x = Math.min(p0.x, p1.x);
        const y = Math.min(p0.y, p1.y);
        const w = Math.abs(p1.x - p0.x);
        const h = Math.abs(p1.y - p0.y);
        ctx.save();
        ctx.fillStyle = "rgba(59, 91, 219, 0.06)";
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = "#3b5bdb";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(x, y, w, h);
        ctx.restore();
      }
    }

    if (
      drawingRef.current &&
      currentPointsRef.current.length > 0 &&
      (activeTool === "pen" ||
        activeTool === "calligraphy" ||
        activeTool === "pencil" ||
        activeTool === "highlighter")
    ) {
      drawStyledStroke(
        ctx,
        currentPointsRef.current,
        strokeWidth,
        colorHex,
        strokeStyle,
        activeTool,
        activeTool === "highlighter" ? 0.35 : 1
      );
    }

    if (lassoPolyRef.current.length > 1) {
      ctx.save();
      ctx.strokeStyle = "#2b59e6";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(lassoPolyRef.current[0].x, lassoPolyRef.current[0].y);
      for (let i = 1; i < lassoPolyRef.current.length; i++) {
        ctx.lineTo(lassoPolyRef.current[i].x, lassoPolyRef.current[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }

    const now = performance.now();
    laserPointsRef.current = laserPointsRef.current.filter((p) => now - p.t < 750);
    if (laserPointsRef.current.length > 1) {
      ctx.save();
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(laserPointsRef.current[0].x, laserPointsRef.current[0].y);
      for (let i = 1; i < laserPointsRef.current.length; i++) {
        ctx.lineTo(laserPointsRef.current[i].x, laserPointsRef.current[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }
  };

  const scheduleActiveRedraw = () => {
    if (rafScheduledRef.current !== null) return;
    rafScheduledRef.current = requestAnimationFrame(() => {
      rafScheduledRef.current = null;
      redrawActiveLayer();
    });
  };

  const redrawInk = () => {
    redrawSavedInk();
    redrawActiveLayer();
  };

  useEffect(() => {
    redrawSavedInk();
    redrawActiveLayer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, playbackMs, selectedStrokeIds, page.width, page.height, renderDpr]);

  useEffect(() => {
    return () => {
      if (rafScheduledRef.current !== null) cancelAnimationFrame(rafScheduledRef.current);
      if (shapeSnapTimerRef.current) clearTimeout(shapeSnapTimerRef.current);
      winCleanupRef.current?.();
    };
  }, []);

  // Native non-passive touch listeners so iOS WebKit Scribble & scroll-bounce are genuinely suppressed
  useEffect(() => {
    const canvas = activeCanvasRef.current;
    if (!canvas) return;

    const onNativeTouchStart = (e: TouchEvent) => {
      const touches = Array.from(e.touches);
      const hasStylus = touches.some(
        (t) => (t as Touch & { touchType?: string }).touchType === "stylus"
      );
      if (hasStylus) {
        e.preventDefault();
      }

      const directTouches = touches.filter(
        (t) => (t as Touch & { touchType?: string }).touchType !== "stylus"
      );
      activeTouchCountRef.current = directTouches.length;

      if (directTouches.length >= 2) {
        // Multi-finger touch: prevent palm/finger strokes without ever touching an active pen stroke
        if (activePointerTypeRef.current !== "pen") {
          suppressStrokeRef.current = true;
          drawingRef.current = false;
          currentPointsRef.current = [];
          lassoPolyRef.current = [];
          scheduleActiveRedraw();
        }
        const t = directTouches[0];
        const prev = touchGestureRef.current;
        touchGestureRef.current = {
          maxTouches: Math.max(prev?.maxTouches ?? 0, directTouches.length),
          startTime: prev?.startTime ?? performance.now(),
          moved: prev?.moved ?? false,
          startX: prev?.startX ?? t.clientX,
          startY: prev?.startY ?? t.clientY,
        };
      }
    };

    const onNativeTouchMove = (e: TouchEvent) => {
      const touches = Array.from(e.touches);
      const hasStylus = touches.some(
        (t) => (t as Touch & { touchType?: string }).touchType === "stylus"
      );
      if (hasStylus) {
        e.preventDefault();
      }
      const g = touchGestureRef.current;
      if (g && touches.length > 0) {
        const t = touches[0];
        if (Math.hypot(t.clientX - g.startX, t.clientY - g.startY) > 16) {
          g.moved = true;
        }
      }
    };

    const onNativeTouchEnd = (e: TouchEvent) => {
      const directTouches = Array.from(e.touches).filter(
        (t) => (t as Touch & { touchType?: string }).touchType !== "stylus"
      );
      activeTouchCountRef.current = directTouches.length;
      if (directTouches.length === 0) {
        suppressStrokeRef.current = false;
      }
      const g = touchGestureRef.current;
      if (!g) return;
      if (directTouches.length === 0) {
        touchGestureRef.current = null;
        const elapsed = performance.now() - g.startTime;
        if (!g.moved && elapsed < 350) {
          if (g.maxTouches === 2) {
            e.preventDefault();
            gestureCallbacksRef.current.onTwoFingerTap?.();
          } else if (g.maxTouches === 3) {
            e.preventDefault();
            gestureCallbacksRef.current.onThreeFingerTap?.();
          } else if (g.maxTouches === 4) {
            e.preventDefault();
            gestureCallbacksRef.current.onFourFingerTap?.();
          }
        }
      }
    };

    canvas.addEventListener("touchstart", onNativeTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onNativeTouchMove, { passive: false });
    canvas.addEventListener("touchend", onNativeTouchEnd, { passive: false });
    canvas.addEventListener("touchcancel", onNativeTouchEnd, { passive: false });
    return () => {
      canvas.removeEventListener("touchstart", onNativeTouchStart);
      canvas.removeEventListener("touchmove", onNativeTouchMove);
      canvas.removeEventListener("touchend", onNativeTouchEnd);
      canvas.removeEventListener("touchcancel", onNativeTouchEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toCanvasCoords = (
    clientX: number,
    clientY: number,
    pressure: number,
    tiltX: number,
    rect: DOMRect
  ): RawStrokePoint => {
    const scaleX = page.width / (rect.width || page.width);
    const scaleY = page.height / (rect.height || page.height);
    let x = (clientX - rect.left) * scaleX;
    let y = (clientY - rect.top) * scaleY;
    if (
      ruler &&
      (activeTool === "pen" ||
        activeTool === "calligraphy" ||
        activeTool === "pencil" ||
        activeTool === "highlighter")
    ) {
      const snapped = snapPointToRuler(x, y, ruler.rx, ruler.ry, ruler.angleDeg, 26);
      if (snapped) {
        x = snapped.x;
        y = snapped.y;
      }
    }
    return {
      x,
      y,
      pressure: pressure && pressure > 0 ? pressure : 0.5,
      tiltX: tiltX || 0,
    };
  };

  const eraseAt = async (px: number, py: number) => {
    let changed = false;
    const removedStrokes: Stroke[] = [];
    const addedStrokes: Stroke[] = [];

    for (const s of strokes) {
      if (erasedInDragRef.current.has(s.id)) continue;
      if (hitTestStroke(s.points, px, py, 14)) {
        erasedInDragRef.current.add(s.id);
        if (eraserMode === "whole" || s.points.length <= 4) {
          removedStrokes.push(s);
          if (onStrokeRemoved) {
            onStrokeRemoved(s.id);
            deleteStroke(s.id).catch(() => {});
          } else {
            await deleteStroke(s.id);
          }
          changed = true;
        } else {
          const slices = splitStrokeAtEraser(s.points, px, py, 18);
          removedStrokes.push(s);
          if (onStrokeRemoved) {
            onStrokeRemoved(s.id);
            deleteStroke(s.id).catch(() => {});
          } else {
            await deleteStroke(s.id);
          }
          for (const slicePts of slices) {
            const sub: Stroke = {
              ...s,
              id: uuid(),
              points: slicePts,
              bbox: computeStrokeBbox(slicePts),
              updatedAt: new Date().toISOString(),
            };
            addedStrokes.push(sub);
            if (onStrokeAdded) {
              onStrokeAdded(sub);
              saveStroke(sub).catch(() => {});
            } else {
              await saveStroke(sub);
            }
          }
          changed = true;
        }
      }
    }

    if (changed) {
      onRegisterUndo({
        undo: async () => {
          for (const a of addedStrokes) {
            onStrokeRemoved?.(a.id);
            await deleteStroke(a.id);
          }
          for (const r of removedStrokes) {
            onStrokeAdded?.(r);
            await saveStroke(r);
          }
          if (!onStrokeAdded || !onStrokeRemoved) onDataChange();
        },
        redo: async () => {
          for (const r of removedStrokes) {
            onStrokeRemoved?.(r.id);
            await deleteStroke(r.id);
          }
          for (const a of addedStrokes) {
            onStrokeAdded?.(a);
            await saveStroke(a);
          }
          if (!onStrokeAdded || !onStrokeRemoved) onDataChange();
        },
      });
      if (!onStrokeRemoved) onDataChange();
    }
  };

  const commitInkStroke = (pts: RawStrokePoint[]) => {
    if (pts.length === 0) return;
    const decimated = decimateStrokePoints(pts, 1.0);
    const now = new Date().toISOString();
    const stroke: Stroke = {
      id: uuid(),
      pageId: page.id,
      toolType: activeTool as Stroke["toolType"],
      colorHex,
      width: strokeWidth,
      style: strokeStyle,
      points: decimated,
      bbox: computeStrokeBbox(decimated),
      audioRecordingId: isRecording ? activeRecordingId : null,
      audioTimestampMs:
        isRecording && recordingStartPerfMs !== null
          ? Math.round(performance.now() - recordingStartPerfMs)
          : null,
      createdAt: now,
      updatedAt: now,
    };

    // Paint immediately onto saved ink layer before clearing active layer to eliminate flicker
    const inkCanvas = inkCanvasRef.current;
    if (inkCanvas) {
      const ctx = inkCanvas.getContext("2d");
      if (ctx) {
        ctx.setTransform(renderDpr, 0, 0, renderDpr, 0, 0);
        drawStyledStroke(
          ctx,
          stroke.points,
          stroke.width,
          stroke.colorHex,
          stroke.style,
          stroke.toolType,
          stroke.toolType === "highlighter" ? 0.35 : 1
        );
      }
    }

    if (onStrokeAdded) {
      onStrokeAdded(stroke);
      saveStroke(stroke).catch(() => {});
    } else {
      saveStroke(stroke).then(() => onDataChange()).catch(() => {});
    }

    onRegisterUndo({
      undo: async () => {
        if (onStrokeRemoved) {
          onStrokeRemoved(stroke.id);
          deleteStroke(stroke.id).catch(() => {});
        } else {
          await deleteStroke(stroke.id);
          onDataChange();
        }
      },
      redo: async () => {
        if (onStrokeAdded) {
          onStrokeAdded(stroke);
          saveStroke(stroke).catch(() => {});
        } else {
          await saveStroke(stroke);
          onDataChange();
        }
      },
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "pen" && !applePencilOnly) {
      onPenDetected?.();
    }

    // Palm rejection: ignore touch strokes while Apple Pencil / Stylus-only mode is on
    if (applePencilOnly && e.pointerType === "touch" && activeTool !== "hand") {
      return;
    }

    // Never let a stray touch interrupt or steal an active stylus stroke
    if (drawingRef.current && activePointerTypeRef.current === "pen" && e.pointerType !== "pen") {
      return;
    }

    // If a palm touched first and then the stylus lands, cancel the palm stroke and take over
    if (
      e.pointerType === "pen" &&
      drawingRef.current &&
      activePointerTypeRef.current !== "pen"
    ) {
      drawingRef.current = false;
      currentPointsRef.current = [];
      lassoPolyRef.current = [];
      winCleanupRef.current?.();
      winCleanupRef.current = null;
    }

    if (suppressStrokeRef.current && e.pointerType !== "pen") {
      return;
    }
    if (e.pointerType === "pen") {
      suppressStrokeRef.current = false;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    strokeRectRef.current = rect;
    const pt = toCanvasCoords(e.clientX, e.clientY, e.pressure, e.tiltX, rect);

    if (zoomBoxRegion && onSelectZoomBoxPoint && activeTool === "hand") {
      onSelectZoomBoxPoint(pt.x, pt.y);
      return;
    }

    if (activeTool === "hand") {
      for (let i = strokes.length - 1; i >= 0; i--) {
        const s = strokes[i];
        if (
          s.audioRecordingId &&
          s.audioTimestampMs !== null &&
          hitTestStroke(s.points, pt.x, pt.y, 16)
        ) {
          onJumpAudio(s.audioRecordingId, s.audioTimestampMs);
          return;
        }
      }
      return;
    }

    if (activeTool === "text") {
      const now = new Date().toISOString();
      const tb: TextBox = {
        id: uuid(),
        pageId: page.id,
        x: Math.max(16, Math.min(page.width - 220, pt.x)),
        y: Math.max(16, Math.min(page.height - 80, pt.y)),
        width: 240,
        height: 64,
        plainText: "Tap to edit text",
        fontSize: 16,
        colorHex,
        bold: false,
        italic: false,
        audioRecordingId: isRecording ? activeRecordingId : null,
        audioTimestampMs:
          isRecording && recordingStartPerfMs !== null
            ? Math.round(performance.now() - recordingStartPerfMs)
            : null,
        createdAt: now,
        updatedAt: now,
      };
      saveTextBox(tb).then(() => {
        setEditingTextId(tb.id);
        onDataChange();
      });
      return;
    }

    if (activeTool === "tape") {
      const now = new Date().toISOString();
      const tape: TapeMask = {
        id: uuid(),
        pageId: page.id,
        x: Math.max(8, pt.x - tapeWidth / 2),
        y: Math.max(8, pt.y - 16),
        width: tapeWidth,
        height: 32,
        colorHex: "#eab308",
        isRevealed: false,
        createdAt: now,
        updatedAt: now,
      };
      saveTapeMask(tape).then(() => onDataChange());
      return;
    }

    activePointerIdRef.current = e.pointerId;
    activePointerTypeRef.current = e.pointerType;
    drawingRef.current = true;
    erasedInDragRef.current.clear();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Some iOS WebKit stylus/synthetic events throw NotFoundError on setPointerCapture
    }

    winCleanupRef.current?.();
    const capturedPointerId = e.pointerId;
    const onWinUp = (we: PointerEvent) => {
      if (we.pointerId !== capturedPointerId) return;
      winCleanupRef.current?.();
      winCleanupRef.current = null;
      if (drawingRef.current && activePointerIdRef.current === capturedPointerId) {
        finishPointer(capturedPointerId, we.pointerType, we.type === "pointercancel");
      }
    };
    window.addEventListener("pointerup", onWinUp);
    window.addEventListener("pointercancel", onWinUp);
    winCleanupRef.current = () => {
      window.removeEventListener("pointerup", onWinUp);
      window.removeEventListener("pointercancel", onWinUp);
    };

    if (activeTool === "lasso") {
      const selBox = getSelectionBbox();
      if (selBox) {
        const [bx0, by0, bx1, by1] = selBox;
        const corners: Array<[number, number, number, number]> = [
          [bx0, by0, bx1, by1],
          [bx1, by0, bx0, by1],
          [bx0, by1, bx1, by0],
          [bx1, by1, bx0, by0],
        ];
        const hitCorner = corners.find(([cx, cy]) => Math.hypot(pt.x - cx, pt.y - cy) <= 14);
        if (hitCorner) {
          const [, , ax, ay] = hitCorner;
          resizingSelectionRef.current = {
            anchorX: ax,
            anchorY: ay,
            origW: Math.max(12, Math.abs(hitCorner[0] - ax)),
            origH: Math.max(12, Math.abs(hitCorner[1] - ay)),
            scaleX: 1,
            scaleY: 1,
          };
          redrawInk();
          return;
        }
        if (pt.x >= bx0 && pt.x <= bx1 && pt.y >= by0 && pt.y <= by1) {
          draggingSelectionRef.current = true;
          dragStartRef.current = { x: pt.x, y: pt.y };
          dragDeltaRef.current = { dx: 0, dy: 0 };
          redrawInk();
          return;
        }
      }
      onSelectStrokes(new Set(), page.id);
      lassoPolyRef.current = [{ x: pt.x, y: pt.y }];
      scheduleActiveRedraw();
      return;
    }

    if (activeTool === "laser") {
      laserPointsRef.current.push({ x: pt.x, y: pt.y, t: performance.now() });
      scheduleActiveRedraw();
      return;
    }

    if (activeTool === "eraser") {
      eraseAt(pt.x, pt.y);
      return;
    }

    currentPointsRef.current = [pt];
    scheduleActiveRedraw();
  };

  const resetShapeSnapTimer = () => {
    if (shapeSnapTimerRef.current) {
      clearTimeout(shapeSnapTimerRef.current);
      shapeSnapTimerRef.current = null;
    }
    if (!shapeSnapEnabled) return;
    if (
      activeTool !== "pen" &&
      activeTool !== "calligraphy" &&
      activeTool !== "pencil" &&
      activeTool !== "highlighter"
    ) {
      return;
    }
    shapeSnapTimerRef.current = setTimeout(() => {
      if (!drawingRef.current || currentPointsRef.current.length < 4) return;
      const snapped = detectAndSnapShape(currentPointsRef.current);
      if (snapped) {
        currentPointsRef.current = snapped;
        redrawActiveLayer();
      }
    }, 420);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (suppressStrokeRef.current && e.pointerType !== "pen") return;
    if (!drawingRef.current || activePointerIdRef.current !== e.pointerId) return;

    const nativeEvt = e.nativeEvent;
    const rawCoalesced =
      typeof nativeEvt.getCoalescedEvents === "function"
        ? nativeEvt.getCoalescedEvents()
        : null;
    const coalesced = rawCoalesced && rawCoalesced.length > 0 ? rawCoalesced : [nativeEvt];

    const rect = strokeRectRef.current ?? e.currentTarget.getBoundingClientRect();

    if (activeTool === "eraser") {
      const pt = toCanvasCoords(e.clientX, e.clientY, e.pressure, e.tiltX, rect);
      eraseAt(pt.x, pt.y);
      return;
    }

    if (activeTool === "lasso") {
      const pt = toCanvasCoords(e.clientX, e.clientY, e.pressure, e.tiltX, rect);
      if (resizingSelectionRef.current) {
        const r = resizingSelectionRef.current;
        const newW = Math.max(16, Math.abs(pt.x - r.anchorX));
        const newH = Math.max(16, Math.abs(pt.y - r.anchorY));
        const s = Math.max(0.25, Math.min(4, (newW / r.origW + newH / r.origH) / 2));
        resizingSelectionRef.current = { ...r, scaleX: s, scaleY: s };
        redrawInk();
        return;
      }
      if (draggingSelectionRef.current) {
        dragDeltaRef.current = {
          dx: pt.x - dragStartRef.current.x,
          dy: pt.y - dragStartRef.current.y,
        };
        redrawInk();
        return;
      }
      lassoPolyRef.current.push({ x: pt.x, y: pt.y });
      scheduleActiveRedraw();
      return;
    }

    if (activeTool === "laser") {
      const pt = toCanvasCoords(e.clientX, e.clientY, e.pressure, e.tiltX, rect);
      laserPointsRef.current.push({ x: pt.x, y: pt.y, t: performance.now() });
      scheduleActiveRedraw();
      return;
    }

    for (const ce of coalesced) {
      // Guard against occasional synthetic WebKit coalesced events at (0, 0)
      if (ce.clientX === 0 && ce.clientY === 0 && currentPointsRef.current.length > 0) {
        continue;
      }
      currentPointsRef.current.push(
        toCanvasCoords(ce.clientX, ce.clientY, ce.pressure, ce.tiltX, rect)
      );
    }
    resetShapeSnapTimer();
    scheduleActiveRedraw();
  };

  const finishPointer = async (
    pointerId: number,
    pointerType: string,
    isCancel: boolean
  ) => {
    if (activePointerIdRef.current !== pointerId) return;
    activePointerIdRef.current = null;
    activePointerTypeRef.current = null;
    strokeRectRef.current = null;
    erasedInDragRef.current.clear();

    if (shapeSnapTimerRef.current) {
      clearTimeout(shapeSnapTimerRef.current);
      shapeSnapTimerRef.current = null;
    }
    if (winCleanupRef.current) {
      winCleanupRef.current();
      winCleanupRef.current = null;
    }

    if (suppressStrokeRef.current && pointerType !== "pen") {
      drawingRef.current = false;
      currentPointsRef.current = [];
      lassoPolyRef.current = [];
      if (activeTouchCountRef.current === 0) {
        suppressStrokeRef.current = false;
      }
      redrawActiveLayer();
      return;
    }

    if (!drawingRef.current) return;
    drawingRef.current = false;

    if (activeTool === "eraser") {
      if (autoDeselectEraser) {
        onAutoDeselectEraser?.();
      }
      return;
    }

    if (activeTool === "lasso") {
      if (resizingSelectionRef.current) {
        const r = resizingSelectionRef.current;
        resizingSelectionRef.current = null;
        if (Math.abs(r.scaleX - 1) > 0.02) {
          const selected = strokes.filter((s) => selectedStrokeIds.has(s.id));
          const before = selected.map((s) => ({ ...s }));
          const after: Stroke[] = [];
          for (const s of selected) {
            const scaled = s.points.map((p) => ({
              ...p,
              x: r.anchorX + (p.x - r.anchorX) * r.scaleX,
              y: r.anchorY + (p.y - r.anchorY) * r.scaleY,
            }));
            const nextStroke: Stroke = {
              ...s,
              points: scaled,
              bbox: computeStrokeBbox(scaled),
              updatedAt: new Date().toISOString(),
            };
            after.push(nextStroke);
            await saveStroke(nextStroke);
          }
          onRegisterUndo({
            undo: async () => {
              for (const b of before) await saveStroke(b);
              onDataChange();
            },
            redo: async () => {
              for (const a of after) await saveStroke(a);
              onDataChange();
            },
          });
          onDataChange();
        } else {
          redrawInk();
        }
        return;
      }
      if (draggingSelectionRef.current) {
        draggingSelectionRef.current = false;
        const { dx, dy } = dragDeltaRef.current;
        dragDeltaRef.current = { dx: 0, dy: 0 };
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          const selected = strokes.filter((s) => selectedStrokeIds.has(s.id));
          const before = selected.map((s) => ({ ...s }));
          const after: Stroke[] = [];
          for (const s of selected) {
            const moved = s.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
            const nextStroke: Stroke = {
              ...s,
              points: moved,
              bbox: computeStrokeBbox(moved),
              updatedAt: new Date().toISOString(),
            };
            after.push(nextStroke);
            await saveStroke(nextStroke);
          }
          onRegisterUndo({
            undo: async () => {
              for (const b of before) await saveStroke(b);
              onDataChange();
            },
            redo: async () => {
              for (const a of after) await saveStroke(a);
              onDataChange();
            },
          });
          onDataChange();
        } else {
          redrawInk();
        }
        return;
      }
      const poly = lassoPolyRef.current;
      lassoPolyRef.current = [];
      const hits = new Set<string>();
      for (const s of strokes) {
        if (s.points.some((p) => pointInLassoPolygon(poly, p.x, p.y))) {
          hits.add(s.id);
        }
      }
      onSelectStrokes(hits, page.id);
      redrawInk();
      return;
    }

    if (activeTool === "laser") {
      setTimeout(() => redrawInk(), 800);
      return;
    }

    if (
      activeTool === "pen" ||
      activeTool === "calligraphy" ||
      activeTool === "pencil" ||
      activeTool === "highlighter"
    ) {
      const pts = currentPointsRef.current;
      currentPointsRef.current = [];
      // Even if pointercancel fires on iOS WebKit for a stylus stroke, commit collected points
      if (pts.length > 0 && (!isCancel || pointerType === "pen")) {
        commitInkStroke(pts);
      }
      redrawActiveLayer();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    finishPointer(e.pointerId, e.pointerType, e.type === "pointercancel");
  };

  const patternBackground = (): React.CSSProperties => {
    const step = 28;
    if (page.pattern === "ruled") {
      return {
        backgroundColor: page.paperColorHex,
        backgroundImage: `linear-gradient(to bottom, transparent ${step - 1}px, #e2e6ef ${step}px)`,
        backgroundSize: `100% ${step}px`,
      };
    }
    if (page.pattern === "grid") {
      return {
        backgroundColor: page.paperColorHex,
        backgroundImage: `linear-gradient(to right, #e5e8f0 1px, transparent 1px), linear-gradient(to bottom, #e5e8f0 1px, transparent 1px)`,
        backgroundSize: `${step}px ${step}px`,
      };
    }
    if (page.pattern === "dot") {
      return {
        backgroundColor: page.paperColorHex,
        backgroundImage: `radial-gradient(#c7cdd9 1.2px, transparent 1.2px)`,
        backgroundSize: `${step}px ${step}px`,
      };
    }
    return { backgroundColor: page.paperColorHex };
  };

  const overlayDisabled = DRAWING_TOOLS.has(activeTool);
  const allowScrollTouchAction =
    activeTool === "hand" || (applePencilOnly && oneFingerScrollWithStylus);

  return (
    <div
      ref={containerRef}
      className="canvas-no-select relative mx-auto w-full overflow-hidden rounded-sm border border-border shadow-card"
      style={{
        maxWidth: `${Math.round(page.width * zoomScale)}px`,
        aspectRatio: `${page.width} / ${page.height}`,
        transform: page.rotation ? `rotate(${page.rotation}deg)` : undefined,
        ...patternBackground(),
      }}
    >
      {/* Narrow/Standard margin guide */}
      {page.marginMode === "standard" && (
        <div
          className="pointer-events-none absolute inset-y-0 left-[64px] border-l border-danger/20"
          aria-hidden="true"
        />
      )}

      {/* PDF Background Layer */}
      {page.pdfAssetKey && (
        <canvas
          ref={pdfCanvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
      )}

      {/* Saved Ink Layer */}
      <canvas
        ref={inkCanvasRef}
        width={Math.round(page.width * renderDpr)}
        height={Math.round(page.height * renderDpr)}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Active Stroke / Lasso / Laser Layer (O(1) rAF batched) */}
      <canvas
        ref={activeCanvasRef}
        width={Math.round(page.width * renderDpr)}
        height={Math.round(page.height * renderDpr)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{
          touchAction: allowScrollTouchAction ? "pan-x pan-y" : "none",
        }}
        className={[
          "absolute inset-0 h-full w-full",
          activeTool === "hand" ? "cursor-grab" : "cursor-crosshair",
        ].join(" ")}
      />

      {/* Zoom View target frame indicator */}
      {zoomBoxRegion && (
        <div
          aria-hidden="true"
          style={{
            left: `${(zoomBoxRegion.x / page.width) * 100}%`,
            top: `${(zoomBoxRegion.y / page.height) * 100}%`,
            width: `${(zoomBoxRegion.w / page.width) * 100}%`,
            height: `${(zoomBoxRegion.h / page.height) * 100}%`,
          }}
          className="pointer-events-none absolute z-20 rounded-sm border-2 border-accent bg-accent-soft/20"
        />
      )}

      {/* Interactive Ruler Overlay */}
      {ruler && onRulerChange && onCloseRuler && (
        <RulerOverlay
          ruler={ruler}
          pageWidth={page.width}
          pageHeight={page.height}
          units={rulerUnits}
          onChange={onRulerChange}
          onClose={onCloseRuler}
        />
      )}

      {/* TextBoxes Layer */}
      {textBoxes.map((tb) => {
        const isEditing = editingTextId === tb.id;
        return (
          <div
            key={tb.id}
            style={{
              left: `${(tb.x / page.width) * 100}%`,
              top: `${(tb.y / page.height) * 100}%`,
              width: `${(tb.width / page.width) * 100}%`,
            }}
            className={[
              "absolute z-10 group",
              overlayDisabled && !isEditing ? "pointer-events-none" : "",
            ].join(" ")}
          >
            {isEditing ? (
              <div className="rounded-sm border border-accent bg-bg/95 p-1.5 shadow-pop space-y-1.5">
                <div
                  onMouseDown={(e) => e.preventDefault()}
                  className="flex flex-wrap items-center gap-1 border-b border-border pb-1 text-xs"
                >
                  <button
                    type="button"
                    aria-label="Toggle bold"
                    onClick={async () => {
                      await saveTextBox({ ...tb, bold: !tb.bold, updatedAt: new Date().toISOString() });
                      onDataChange();
                    }}
                    className={`rounded-sm px-1.5 py-0.5 font-bold ${
                      tb.bold ? "bg-accent text-on-accent" : "text-text-muted hover:bg-surface-hover"
                    }`}
                  >
                    B
                  </button>
                  <button
                    type="button"
                    aria-label="Toggle italic"
                    onClick={async () => {
                      await saveTextBox({ ...tb, italic: !tb.italic, updatedAt: new Date().toISOString() });
                      onDataChange();
                    }}
                    className={`rounded-sm px-1.5 py-0.5 italic ${
                      tb.italic ? "bg-accent text-on-accent" : "text-text-muted hover:bg-surface-hover"
                    }`}
                  >
                    I
                  </button>
                  <button
                    type="button"
                    aria-label="Decrease font size"
                    onClick={async () => {
                      await saveTextBox({
                        ...tb,
                        fontSize: Math.max(10, tb.fontSize - 2),
                        updatedAt: new Date().toISOString(),
                      });
                      onDataChange();
                    }}
                    className="rounded-sm px-1.5 py-0.5 text-text-muted hover:bg-surface-hover"
                  >
                    A-
                  </button>
                  <button
                    type="button"
                    aria-label="Increase font size"
                    onClick={async () => {
                      await saveTextBox({
                        ...tb,
                        fontSize: Math.min(40, tb.fontSize + 2),
                        updatedAt: new Date().toISOString(),
                      });
                      onDataChange();
                    }}
                    className="rounded-sm px-1.5 py-0.5 text-text-muted hover:bg-surface-hover"
                  >
                    A+
                  </button>
                  {["#14171c", "#3b5bdb", "#c92a2a", "#1b7a48", "#9c5700"].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Text color ${hex}`}
                      onClick={async () => {
                        await saveTextBox({ ...tb, colorHex: hex, updatedAt: new Date().toISOString() });
                        onDataChange();
                      }}
                      className={`h-4 w-4 rounded-full border ${
                        tb.colorHex === hex ? "ring-2 ring-accent border-text" : "border-border"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <textarea
                  autoFocus
                  defaultValue={tb.plainText}
                  rows={3}
                  style={{
                    color: tb.colorHex,
                    fontSize: `${tb.fontSize}px`,
                    fontWeight: tb.bold ? 700 : 400,
                    fontStyle: tb.italic ? "italic" : "normal",
                  }}
                  onBlur={async (e) => {
                    await saveTextBox({
                      ...tb,
                      plainText: e.target.value,
                      updatedAt: new Date().toISOString(),
                    });
                    setEditingTextId(null);
                    onDataChange();
                  }}
                  className="w-full resize-none bg-transparent text-text focus:outline-none"
                />
              </div>
            ) : (
              <div
                onClick={() => {
                  if (activeTool === "hand" && tb.audioRecordingId && tb.audioTimestampMs !== null) {
                    onJumpAudio(tb.audioRecordingId, tb.audioTimestampMs);
                  } else {
                    setEditingTextId(tb.id);
                  }
                }}
                className="relative cursor-text rounded-sm border border-transparent p-1 hover:border-border"
              >
                <p
                  style={{
                    color: tb.colorHex,
                    fontSize: `${tb.fontSize}px`,
                    fontWeight: tb.bold ? 700 : 400,
                    fontStyle: tb.italic ? "italic" : "normal",
                  }}
                  className="whitespace-pre-wrap"
                >
                  {tb.plainText}
                </p>
                <button
                  type="button"
                  aria-label="Delete text box"
                  onClick={async (e) => {
                    e.stopPropagation();
                    await deleteTextBox(tb.id);
                    onDataChange();
                  }}
                  className="absolute -right-2 -top-2 hidden group-hover:flex h-5 w-5 items-center justify-center rounded-full bg-danger text-on-danger"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        );
      })}

      {/* Media Objects Layer (Images, Sticky Notes, Stickers, Math SVG, Web Clips) */}
      {mediaObjects.map((m) => {
        const isDragging = draggingMedia?.id === m.id;
        const curX = isDragging ? m.x + draggingMedia.dx : m.x;
        const curY = isDragging ? m.y + draggingMedia.dy : m.y;
        return (
          <div
            key={m.id}
            onPointerDown={(e) => {
              if (activeTool !== "hand") return;
              e.stopPropagation();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              setDraggingMedia({
                id: m.id,
                startClientX: e.clientX,
                startClientY: e.clientY,
                origX: m.x,
                origY: m.y,
                dx: 0,
                dy: 0,
              });
            }}
            onPointerMove={(e) => {
              if (!isDragging || !inkCanvasRef.current) return;
              const rect = inkCanvasRef.current.getBoundingClientRect();
              const scaleX = page.width / rect.width;
              const scaleY = page.height / rect.height;
              setDraggingMedia((prev) =>
                prev
                  ? {
                      ...prev,
                      dx: (e.clientX - prev.startClientX) * scaleX,
                      dy: (e.clientY - prev.startClientY) * scaleY,
                    }
                  : null
              );
            }}
            onPointerUp={async () => {
              if (!isDragging) return;
              const finalX = Math.max(0, Math.min(page.width - m.width, curX));
              const finalY = Math.max(0, Math.min(page.height - m.height, curY));
              setDraggingMedia(null);
              if (Math.abs(finalX - m.x) > 0.5 || Math.abs(finalY - m.y) > 0.5) {
                await saveMediaObject({
                  ...m,
                  x: finalX,
                  y: finalY,
                  updatedAt: new Date().toISOString(),
                });
                onDataChange();
              }
            }}
            style={{
              left: `${(curX / page.width) * 100}%`,
              top: `${(curY / page.height) * 100}%`,
              width: `${(m.width / page.width) * 100}%`,
            }}
            className={[
              "absolute z-10 group touch-none",
              overlayDisabled ? "pointer-events-none" : "",
              activeTool === "hand" ? "cursor-move hover:ring-2 hover:ring-accent/60 rounded-sm" : "",
            ].join(" ")}
          >
            {m.type === "sticky_note" ? (
              <div className="rounded-sm border border-warning/40 bg-warning/15 p-2.5 shadow-card">
                <textarea
                  defaultValue={m.metadata.text || "Sticky Note"}
                  rows={3}
                  onBlur={async (e) => {
                    await saveMediaObject({
                      ...m,
                      metadata: { ...m.metadata, text: e.target.value },
                      updatedAt: new Date().toISOString(),
                    });
                  }}
                  className="w-full resize-none bg-transparent text-xs text-text focus:outline-none"
                />
              </div>
            ) : m.type === "sticker" ? (
              <div className="select-none text-3xl text-center">{m.metadata.emoji || "⭐"}</div>
            ) : m.type === "math_svg" ? (
              <div className="rounded-sm border border-accent/40 bg-accent-soft px-3 py-1.5 font-mono text-sm text-accent">
                {m.metadata.formula || "f(x) = x²"}
              </div>
            ) : m.type === "web_clip" ? (
              <a
                href={m.metadata.url || "#"}
                target="_blank"
                rel="noreferrer"
                className="block rounded-md border border-border bg-surface-elevated p-2.5 shadow-card hover:border-accent"
              >
                <p className="text-xs font-semibold text-accent truncate">
                  {m.metadata.title || "Web Clip"}
                </p>
                <p className="text-[11px] text-text-muted truncate">{m.metadata.url}</p>
              </a>
            ) : m.dataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={m.dataUrl}
                alt="Inserted media"
                draggable={false}
                className="w-full rounded-sm shadow-card select-none"
              />
            ) : null}

            <button
              type="button"
              aria-label="Remove media"
              onClick={async (e) => {
                e.stopPropagation();
                await deleteMediaObject(m.id);
                onDataChange();
              }}
              className="absolute -right-2 -top-2 hidden group-hover:flex h-5 w-5 items-center justify-center rounded-full bg-danger text-on-danger"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        );
      })}

      {/* Tape Masks Layer (Study tap-to-reveal) */}
      {tapeMasks.map((t) => (
        <div
          key={t.id}
          style={{
            left: `${(t.x / page.width) * 100}%`,
            top: `${(t.y / page.height) * 100}%`,
            width: `${(t.width / page.width) * 100}%`,
            height: `${(t.height / page.height) * 100}%`,
            backgroundColor: t.isRevealed ? "transparent" : t.colorHex,
          }}
          onClick={async () => {
            await saveTapeMask({
              ...t,
              isRevealed: !t.isRevealed,
              updatedAt: new Date().toISOString(),
            });
            onDataChange();
          }}
          role="button"
          tabIndex={0}
          aria-label={t.isRevealed ? "Hide tape mask" : "Reveal tape mask"}
          className={[
            "absolute z-20 cursor-pointer rounded-sm border transition-opacity",
            overlayDisabled ? "pointer-events-none" : "",
            t.isRevealed
              ? "border-dashed border-warning opacity-40"
              : "border-warning shadow-card opacity-95",
          ].join(" ")}
        >
          <button
            type="button"
            aria-label="Delete tape"
            onClick={async (e) => {
              e.stopPropagation();
              await deleteTapeMask(t.id);
              onDataChange();
            }}
            className="absolute -right-2 -top-2 flex h-4 w-4 items-center justify-center rounded-full bg-danger text-on-danger text-[10px]"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
