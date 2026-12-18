"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Columns,
  Copy,
  FileText,
  Layers,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Palette,
  PenLine,
  Presentation,
  Redo2,
  Share2,
  Sigma,
  Trash2,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Toast, type ToastVariant } from "@/components/ui/Toast";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PALETTE_48, ToolboxBar } from "@/components/editor/ToolboxBar";
import { AudioBar } from "@/components/editor/AudioBar";
import { PageCanvas } from "@/components/editor/PageCanvas";
import { ZoomControls } from "@/components/editor/ZoomControls";
import { ZoomViewPane, type ZoomBoxRegion } from "@/components/editor/ZoomViewPane";
import type { RulerState } from "@/components/editor/RulerOverlay";
import {
  ExportModal,
  InsertMediaModal,
  PageManagerModal,
  PaperTemplateModal,
  SplitNoteModal,
} from "@/components/editor/EditorModals";
import {
  addPage,
  deletePage,
  deleteStroke,
  getNote,
  getSettings,
  listAudioRecordings,
  listMediaObjects,
  listNotes,
  listPages,
  listPdfOutlines,
  listStrokes,
  listTapeMasks,
  listTextBoxes,
  reorderPages,
  saveMediaObject,
  saveSettings,
  saveStroke,
  saveTextBox,
  updateNote,
  updatePage,
  upsertOcrIndex,
  uuid,
} from "@/lib/data/db";
import { exportNote, type ExportFormat } from "@/lib/data/export";
import { importPdfToNote } from "@/lib/data/pdfImport";
import { recognizeStrokesText } from "@/lib/ocr/handwritingOcr";
import type {
  AudioRecording,
  EraserMode,
  MarginMode,
  MediaObject,
  Note,
  Page,
  PaperPattern,
  PdfOutlineItem,
  Stroke,
  StrokeStyle,
  TapeMask,
  TextBox,
  ToolType,
} from "@/lib/data/types";
import type { RawStrokePoint } from "@/lib/wasm/inkEngine";
import { loadInkEngine } from "@/lib/wasm/inkEngine";

interface PageBundle {
  page: Page;
  strokes: Stroke[];
  textBoxes: TextBox[];
  mediaObjects: MediaObject[];
  tapeMasks: TapeMask[];
}

export default function NoteEditorClient({ noteId }: { noteId: string }) {
  const [note, setNote] = useState<Note | null>(null);
  const [allNotes, setAllNotes] = useState<Note[]>([]);
  const [bundles, setBundles] = useState<PageBundle[]>([]);
  const [recordings, setRecordings] = useState<AudioRecording[]>([]);
  const [pdfOutlines, setPdfOutlines] = useState<PdfOutlineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePageId, setActivePageId] = useState<string | null>(null);

  const [activeTool, setActiveTool] = useState<ToolType>("pen");
  const prevWritingToolRef = useRef<ToolType>("pen");
  const [colorHex, setColorHex] = useState("#14171c");
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [strokeStyle, setStrokeStyle] = useState<StrokeStyle>("solid");
  const [shapeSnapEnabled, setShapeSnapEnabled] = useState(false);
  const [eraserMode, setEraserMode] = useState<EraserMode>("whole");
  const [autoDeselectEraser, setAutoDeselectEraser] = useState(false);
  const [tapeWidth, setTapeWidth] = useState(180);
  const [focusMode, setFocusMode] = useState(false);
  const [presentationMode, setPresentationMode] = useState(false);
  const [applePencilOnly, setApplePencilOnly] = useState(false);
  const [oneFingerScrollWithStylus, setOneFingerScrollWithStylus] = useState(true);
  const [pinchZoomEnabled, setPinchZoomEnabled] = useState(true);
  const [focusGestureEnabled, setFocusGestureEnabled] = useState(true);
  const [rulerUnits, setRulerUnits] = useState<"metric" | "imperial">("metric");

  // Zoom & Zoom View state
  const [zoomScale, setZoomScale] = useState(1);
  const zoomScaleRef = useRef(1);
  zoomScaleRef.current = zoomScale;
  const scrollContainerRef = useRef<HTMLElement>(null);
  const [zoomViewOpen, setZoomViewOpen] = useState(false);
  const [zoomBoxRegion, setZoomBoxRegion] = useState<ZoomBoxRegion>({
    x: 40,
    y: 120,
    w: 360,
    h: 110,
  });

  // Ruler overlay
  const [ruler, setRuler] = useState<RulerState | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingStartPerfMs, setRecordingStartPerfMs] = useState<number | null>(null);
  const [activeRecordingId, setActiveRecordingId] = useState<string | null>(null);
  const [playbackMs, setPlaybackMs] = useState<number | null>(null);
  const [jumpRequestMs, setJumpRequestMs] = useState<number | null>(null);

  const [selectedStrokes, setSelectedStrokes] = useState<{
    pageId: string;
    ids: Set<string>;
  }>({ pageId: "", ids: new Set() });
  const [recolorOpen, setRecolorOpen] = useState(false);
  const recolorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!recolorOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (recolorRef.current && !recolorRef.current.contains(e.target as Node)) {
        setRecolorOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [recolorOpen]);

  useEffect(() => {
    if (selectedStrokes.ids.size === 0) setRecolorOpen(false);
  }, [selectedStrokes.ids.size]);

  const [insertOpen, setInsertOpen] = useState(false);
  const [pageMgrOpen, setPageMgrOpen] = useState(false);
  const [paperOpen, setPaperOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitNoteId, setSplitNoteId] = useState<string | null>(null);
  const [splitNote, setSplitNote] = useState<Note | null>(null);
  const [splitBundles, setSplitBundles] = useState<PageBundle[]>([]);

  const undoStackRef = useRef<Array<{ undo: () => Promise<void>; redo: () => Promise<void> }>>([]);
  const redoStackRef = useRef<Array<{ undo: () => Promise<void>; redo: () => Promise<void> }>>([]);
  const [toast, setToast] = useState<{ variant: ToastVariant; message: string } | null>(null);

  const loadAll = useCallback(async () => {
    if (!noteId) {
      setLoading(false);
      return;
    }
    await loadInkEngine();
    const [n, notesList, pages, recs, outlines, settings] = await Promise.all([
      getNote(noteId),
      listNotes(false),
      listPages(noteId),
      listAudioRecordings(noteId),
      listPdfOutlines(noteId),
      getSettings(),
    ]);
    if (!n) {
      setLoading(false);
      return;
    }
    const loadedBundles = await Promise.all(
      pages.map(async (p) => ({
        page: p,
        strokes: await listStrokes(p.id),
        textBoxes: await listTextBoxes(p.id),
        mediaObjects: await listMediaObjects(p.id),
        tapeMasks: await listTapeMasks(p.id),
      }))
    );
    setNote(n);
    setAllNotes(notesList);
    setBundles(loadedBundles);
    setRecordings(recs);
    setPdfOutlines(outlines.flatMap((o) => o.items));
    setApplePencilOnly(!settings.fingerDrawingEnabled);
    setOneFingerScrollWithStylus(settings.oneFingerScrollWithStylus);
    setPinchZoomEnabled(settings.pinchZoomEnabled);
    setAutoDeselectEraser(settings.autoDeselectEraser);
    setFocusGestureEnabled(settings.focusGestureEnabled);
    setRulerUnits(settings.rulerUnits);
    if (typeof n.lastZoomScale === "number" && n.lastZoomScale >= 0.5 && n.lastZoomScale <= 4) {
      setZoomScale(n.lastZoomScale);
    }
    if (loadedBundles.length > 0) {
      setActivePageId((prev) => prev ?? loadedBundles[0].page.id);
    }
    if (recs.length > 0 && !activeRecordingId) {
      setActiveRecordingId(recs[0].id);
    }
    setLoading(false);
  }, [noteId, activeRecordingId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Persist zoom scale per note (debounced)
  const updateZoom = useCallback(
    (nextZoom: number) => {
      const clamped = Math.max(0.5, Math.min(4, +nextZoom.toFixed(2)));
      setZoomScale(clamped);
      if (note) {
        updateNote(note.id, { lastZoomScale: clamped }).catch(() => {});
      }
    },
    [note]
  );

  // Two-finger pinch-to-zoom & Ctrl/Cmd+Wheel zoom on canvas scroll container
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !pinchZoomEnabled) return;

    let pinchStartDist = 0;
    let pinchStartScale = 1;
    let isPinching = false;

    const getTouchDist = (t0: Touch, t1: Touch) =>
      Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

    const onTouchStart = (e: TouchEvent) => {
      const direct = Array.from(e.touches).filter(
        (t) => (t as Touch & { touchType?: string }).touchType !== "stylus"
      );
      if (direct.length === 2) {
        pinchStartDist = getTouchDist(direct[0], direct[1]);
        pinchStartScale = zoomScaleRef.current;
        isPinching = false;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const direct = Array.from(e.touches).filter(
        (t) => (t as Touch & { touchType?: string }).touchType !== "stylus"
      );
      if (direct.length === 2 && pinchStartDist > 10) {
        const dist = getTouchDist(direct[0], direct[1]);
        if (Math.abs(dist - pinchStartDist) > 12) {
          isPinching = true;
        }
        if (isPinching) {
          e.preventDefault();
          const ratio = dist / pinchStartDist;
          const next = Math.max(0.5, Math.min(4, +(pinchStartScale * ratio).toFixed(2)));
          setZoomScale(next);
        }
      }
    };

    const onTouchEnd = () => {
      if (isPinching) {
        isPinching = false;
        if (note) {
          updateNote(note.id, { lastZoomScale: zoomScaleRef.current }).catch(() => {});
        }
      }
      pinchStartDist = 0;
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.15 : -0.15;
      updateZoom(zoomScaleRef.current + delta);
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("wheel", onWheel);
    };
  }, [pinchZoomEnabled, note, updateZoom]);

  useEffect(() => {
    if (!splitNoteId) {
      setSplitNote(null);
      setSplitBundles([]);
      return;
    }
    (async () => {
      const sn = await getNote(splitNoteId);
      const sp = await listPages(splitNoteId);
      const sb = await Promise.all(
        sp.map(async (p) => ({
          page: p,
          strokes: await listStrokes(p.id),
          textBoxes: await listTextBoxes(p.id),
          mediaObjects: await listMediaObjects(p.id),
          tapeMasks: await listTapeMasks(p.id),
        }))
      );
      setSplitNote(sn ?? null);
      setSplitBundles(sb);
    })();
  }, [splitNoteId]);

  const handleSelectTool = (tool: ToolType) => {
    if (
      tool !== "eraser" &&
      ["pen", "calligraphy", "pencil", "highlighter"].includes(tool)
    ) {
      prevWritingToolRef.current = tool;
    }
    setActiveTool(tool);
  };

  const handleUndo = async () => {
    const entry = undoStackRef.current.pop();
    if (!entry) return;
    await entry.undo();
    redoStackRef.current.push(entry);
  };

  const handleRedo = async () => {
    const entry = redoStackRef.current.pop();
    if (!entry) return;
    await entry.redo();
    undoStackRef.current.push(entry);
  };

  const handleLassoAction = async (
    action: "recolor" | "duplicate" | "delete" | "toText" | "toMath",
    overrideColorHex?: string
  ) => {
    const targetBundle = bundles.find((b) => b.page.id === selectedStrokes.pageId);
    if (!targetBundle || selectedStrokes.ids.size === 0) return;
    const chosen = targetBundle.strokes.filter((s) => selectedStrokes.ids.has(s.id));

    if (action === "delete") {
      for (const s of chosen) await deleteStroke(s.id);
      setSelectedStrokes({ pageId: "", ids: new Set() });
      undoStackRef.current.push({
        undo: async () => {
          for (const s of chosen) await saveStroke(s);
          await loadAll();
        },
        redo: async () => {
          for (const s of chosen) await deleteStroke(s.id);
          await loadAll();
        },
      });
      await loadAll();
      return;
    }
    if (action === "recolor") {
      const nextHex = overrideColorHex ?? colorHex;
      const before = chosen.map((s) => ({ ...s }));
      const after: Stroke[] = [];
      for (const s of chosen) {
        const nextS = { ...s, colorHex: nextHex, updatedAt: new Date().toISOString() };
        after.push(nextS);
        await saveStroke(nextS);
      }
      undoStackRef.current.push({
        undo: async () => {
          for (const s of before) await saveStroke(s);
          await loadAll();
        },
        redo: async () => {
          for (const s of after) await saveStroke(s);
          await loadAll();
        },
      });
      setRecolorOpen(false);
      setSelectedStrokes({ pageId: "", ids: new Set() });
      await loadAll();
      return;
    }
    if (action === "duplicate") {
      const newIds = new Set<string>();
      const created: Stroke[] = [];
      for (const s of chosen) {
        const newId = uuid();
        newIds.add(newId);
        const shifted = s.points.map((p) => ({ ...p, x: p.x + 28, y: p.y + 28 }));
        const dup: Stroke = {
          ...s,
          id: newId,
          points: shifted,
          bbox: [s.bbox[0] + 28, s.bbox[1] + 28, s.bbox[2] + 28, s.bbox[3] + 28],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        created.push(dup);
        await saveStroke(dup);
      }
      undoStackRef.current.push({
        undo: async () => {
          for (const c of created) await deleteStroke(c.id);
          await loadAll();
        },
        redo: async () => {
          for (const c of created) await saveStroke(c);
          await loadAll();
        },
      });
      setSelectedStrokes({ pageId: targetBundle.page.id, ids: newIds });
      await loadAll();
      return;
    }
    if (action === "toText" || action === "toMath") {
      const minX = Math.min(...chosen.map((s) => s.bbox[0]));
      const minY = Math.min(...chosen.map((s) => s.bbox[1]));
      if (action === "toText") {
        setToast({ variant: "info", message: "Recognizing handwriting..." });
        let recognized = "";
        try {
          recognized = await recognizeStrokesText(chosen);
        } catch {
          recognized = "";
        }
        for (const s of chosen) await deleteStroke(s.id);
        await saveTextBox({
          id: uuid(),
          pageId: targetBundle.page.id,
          x: minX,
          y: minY,
          width: 260,
          height: 60,
          plainText: recognized || "Converted handwritten note",
          fontSize: 16,
          colorHex: "#14171c",
          bold: false,
          italic: false,
          audioRecordingId: null,
          audioTimestampMs: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        if (note) {
          await upsertOcrIndex(note.id, targetBundle.page.id, recognized);
        }
      } else {
        for (const s of chosen) await deleteStroke(s.id);
        await saveMediaObject({
          id: uuid(),
          pageId: targetBundle.page.id,
          type: "math_svg",
          x: minX,
          y: minY,
          width: 220,
          height: 48,
          assetKey: null,
          dataUrl: null,
          metadata: { formula: "∫ f(x) dx = F(x) + C" },
          audioRecordingId: null,
          audioTimestampMs: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      setSelectedStrokes({ pageId: "", ids: new Set() });
      await loadAll();
      setToast({ variant: "success", message: "Converted selection." });
    }
  };

  if (loading) {
    return (
      <main className="flex h-screen items-center justify-center bg-canvas-bg">
        <div className="h-10 w-48 animate-pulse rounded-md bg-surface" />
      </main>
    );
  }

  if (!note) {
    return (
      <main className="flex h-screen flex-col items-center justify-center gap-3 p-6">
        <FileText className="h-10 w-10 text-text-muted" />
        <p className="text-sm font-medium text-text">Note not found.</p>
        <Link href="/">
          <Button variant="primary" size="sm">
            Back to Library
          </Button>
        </Link>
      </main>
    );
  }

  const activeBundle = bundles.find((b) => b.page.id === activePageId) ?? bundles[0];
  const activePage = activeBundle?.page;
  const hideChrome = focusMode || presentationMode;

  const fitToWidth = () => {
    const el = scrollContainerRef.current;
    if (!el || !activePage) {
      updateZoom(1);
      return;
    }
    const avail = Math.max(280, el.clientWidth - 32);
    updateZoom(Math.min(2.5, Math.max(0.5, avail / activePage.width)));
  };

  const handleZoomViewCommit = async (
    points: RawStrokePoint[],
    bbox: [number, number, number, number]
  ) => {
    if (!activePage) return;
    const tool: Stroke["toolType"] = ["pen", "calligraphy", "pencil", "highlighter"].includes(
      activeTool
    )
      ? (activeTool as Stroke["toolType"])
      : "pen";
    const now = new Date().toISOString();
    const stroke: Stroke = {
      id: uuid(),
      pageId: activePage.id,
      toolType: tool,
      colorHex,
      width: strokeWidth,
      style: strokeStyle,
      points,
      bbox,
      audioRecordingId: isRecording ? activeRecordingId : null,
      audioTimestampMs:
        isRecording && recordingStartPerfMs !== null
          ? Math.round(performance.now() - recordingStartPerfMs)
          : null,
      createdAt: now,
      updatedAt: now,
    };
    setBundles((prev) =>
      prev.map((bundle) =>
        bundle.page.id === activePage.id
          ? { ...bundle, strokes: [...bundle.strokes, stroke] }
          : bundle
      )
    );
    await saveStroke(stroke);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas-bg">
      {!hideChrome && (
        <header className="flex items-center justify-between gap-2 border-b border-border bg-bg px-3 pt-[env(safe-area-inset-top)] min-h-[calc(52px+env(safe-area-inset-top))] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/"
              aria-label="Back to Library"
              className="rounded-md p-1.5 text-text-muted hover:bg-surface-hover hover:text-text"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <Button variant="icon" size="sm" onClick={handleUndo} aria-label="Undo">
              <Undo2 className="h-4 w-4" />
            </Button>
            <Button variant="icon" size="sm" onClick={handleRedo} aria-label="Redo">
              <Redo2 className="h-4 w-4" />
            </Button>
            <input
              type="text"
              aria-label="Note title"
              value={note.title}
              onChange={(e) => setNote({ ...note, title: e.target.value })}
              onBlur={() => updateNote(note.id, { title: note.title })}
              className="min-w-0 truncate rounded-sm bg-transparent px-1.5 py-1 text-sm font-semibold text-text hover:bg-surface focus:bg-surface focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant={applePencilOnly ? "primary" : "ghost"}
              size="sm"
              onClick={() => {
                const next = !applePencilOnly;
                setApplePencilOnly(next);
                saveSettings({ fingerDrawingEnabled: !next }).catch(() => {});
              }}
              aria-pressed={applePencilOnly}
              aria-label="Apple Pencil palm rejection"
              title={
                applePencilOnly
                  ? "Palm Rejection ON (Stylus writes, 1-finger scrolls)"
                  : "Palm Rejection OFF (Finger + Stylus write)"
              }
              className="px-2 text-xs"
            >
              <PenLine className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {applePencilOnly ? "Pencil Only" : "Finger + Pen"}
              </span>
            </Button>
            <ThemeToggle />
            <Button
              variant="icon"
              size="sm"
              onClick={() => setSplitOpen(true)}
              aria-label="Split view"
            >
              <Columns className="h-4 w-4" />
            </Button>
            <Button
              variant="icon"
              size="sm"
              onClick={() => setPageMgrOpen(true)}
              aria-label="Page manager"
            >
              <Layers className="h-4 w-4" />
            </Button>
            <Button
              variant="icon"
              size="sm"
              onClick={() => setPaperOpen(true)}
              aria-label="Paper and templates"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
            <Button
              variant="icon"
              size="sm"
              onClick={() => setExportOpen(true)}
              aria-label="Export note"
            >
              <Share2 className="h-4 w-4" />
            </Button>
            <Button
              variant="icon"
              size="sm"
              onClick={() => {
                setPresentationMode(true);
                setActiveTool("laser");
              }}
              aria-label="Presentation mode"
              title="Presentation mode"
            >
              <Presentation className="h-4 w-4" />
            </Button>
            <Button
              variant="icon"
              size="sm"
              onClick={() => setFocusMode(true)}
              aria-label="Focus mode"
            >
              <Maximize2 className="h-4 w-4" />
            </Button>
          </div>
        </header>
      )}

      {!hideChrome && (
        <AudioBar
          noteId={note.id}
          recordings={recordings}
          onRecordingsChange={setRecordings}
          activeRecordingId={activeRecordingId}
          onActiveRecordingChange={setActiveRecordingId}
          isRecording={isRecording}
          onRecordingStateChange={(rec, startMs, recId) => {
            setIsRecording(rec);
            setRecordingStartPerfMs(startMs);
            if (recId) setActiveRecordingId(recId);
          }}
          playbackMs={playbackMs}
          onPlaybackMsChange={setPlaybackMs}
          jumpRequestMs={jumpRequestMs}
          onJumpHandled={() => setJumpRequestMs(null)}
        />
      )}

      {!presentationMode && (
        <div
          className={[
            "relative z-20 flex items-center justify-center bg-canvas-bg/80 backdrop-blur-sm",
            focusMode ? "pt-[env(safe-area-inset-top)]" : "",
          ].join(" ")}
        >
          <ToolboxBar
            activeTool={activeTool}
            onSelectTool={handleSelectTool}
            colorHex={colorHex}
            onChangeColor={setColorHex}
            strokeWidth={strokeWidth}
            onChangeWidth={setStrokeWidth}
            strokeStyle={strokeStyle}
            onChangeStrokeStyle={setStrokeStyle}
            shapeSnapEnabled={shapeSnapEnabled}
            onToggleShapeSnap={() => setShapeSnapEnabled((p) => !p)}
            eraserMode={eraserMode}
            onChangeEraserMode={setEraserMode}
            autoDeselectEraser={autoDeselectEraser}
            onToggleAutoDeselectEraser={() => {
              const next = !autoDeselectEraser;
              setAutoDeselectEraser(next);
              saveSettings({ autoDeselectEraser: next }).catch(() => {});
            }}
            tapeWidth={tapeWidth}
            onChangeTapeWidth={setTapeWidth}
            rulerOpen={ruler !== null}
            onToggleRuler={() =>
              setRuler((prev) =>
                prev
                  ? null
                  : {
                      rx: Math.round((activePage?.width ?? 816) / 2),
                      ry: 240,
                      angleDeg: 0,
                    }
              )
            }
            onOpenInsert={() => setInsertOpen(true)}
            focusMode={focusMode}
          />
          {focusMode && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setFocusMode(false)}
              aria-label="Exit focus mode"
              className="ml-2"
            >
              <Minimize2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      )}

      {presentationMode && (
        <div className="fixed right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-40">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setPresentationMode(false)}
            aria-label="Exit presentation mode"
          >
            <Minimize2 className="h-3.5 w-3.5" />
            <span>Exit Present</span>
          </Button>
        </div>
      )}

      {selectedStrokes.ids.size > 0 && (
        <div
          role="toolbar"
          aria-label="Selection actions"
          className="animate-pop-in fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 z-30 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-2xl sm:rounded-pill border border-border bg-surface-elevated/95 px-2 py-1.5 text-xs shadow-pop backdrop-blur-md"
        >
          <span className="px-1.5 font-medium text-text-muted whitespace-nowrap">
            <span className="hidden md:inline">Drag box · </span>
            {selectedStrokes.ids.size} sel
          </span>
          <div className="h-4 w-px bg-border" />
          <div ref={recolorRef} className="relative">
            <Button variant="ghost" size="sm" onClick={() => setRecolorOpen((p) => !p)}>
              <Palette className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Recolor</span>
            </Button>
            {recolorOpen && (
              <div
                role="dialog"
                aria-label="Recolor selection"
                className="animate-pop-in absolute bottom-11 left-0 z-40 w-60 rounded-lg border border-border bg-surface-elevated p-2.5 shadow-pop"
              >
                <div className="grid grid-cols-6 gap-1.5">
                  {PALETTE_48.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Recolor to ${hex}`}
                      onClick={() => handleLassoAction("recolor", hex)}
                      className="h-6 w-6 rounded-full border border-border transition-transform hover:scale-110"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
          <Button variant="ghost" size="sm" onClick={() => handleLassoAction("duplicate")}>
            <Copy className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Duplicate</span>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => handleLassoAction("toText")}>
            <Type className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Text</span>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => handleLassoAction("toMath")}>
            <Sigma className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Math</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => handleLassoAction("delete")}
            className="text-danger hover:text-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="icon"
            size="sm"
            aria-label="Clear selection"
            onClick={() => setSelectedStrokes({ pageId: "", ids: new Set() })}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      <div
        className={[
          "flex-1 overflow-hidden grid",
          splitNote
            ? "grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border"
            : "grid-cols-1",
        ].join(" ")}
      >
        <main
          ref={scrollContainerRef}
          className="overflow-auto p-3 sm:p-6 space-y-6"
        >
          {bundles.map((b) => {
            const isCurrentActive = b.page.id === activePage?.id;
            return (
              <div
                key={b.page.id}
                id={`page-${b.page.id}`}
                onPointerDown={() => setActivePageId(b.page.id)}
              >
                <PageCanvas
                  page={b.page}
                  strokes={b.strokes}
                  textBoxes={b.textBoxes}
                  mediaObjects={b.mediaObjects}
                  tapeMasks={b.tapeMasks}
                  activeTool={activeTool}
                  colorHex={colorHex}
                  strokeWidth={strokeWidth}
                  strokeStyle={strokeStyle}
                  shapeSnapEnabled={shapeSnapEnabled}
                  eraserMode={eraserMode}
                  autoDeselectEraser={autoDeselectEraser}
                  onAutoDeselectEraser={() => setActiveTool(prevWritingToolRef.current)}
                  tapeWidth={tapeWidth}
                  zoomScale={zoomScale}
                  isRecording={isRecording}
                  recordingStartPerfMs={recordingStartPerfMs}
                  activeRecordingId={activeRecordingId}
                  playbackMs={playbackMs}
                  selectedStrokeIds={
                    selectedStrokes.pageId === b.page.id ? selectedStrokes.ids : new Set()
                  }
                  onSelectStrokes={(ids, pid) => setSelectedStrokes({ pageId: pid, ids })}
                  onJumpAudio={(recId, ts) => {
                    setActiveRecordingId(recId);
                    setJumpRequestMs(ts);
                  }}
                  onDataChange={loadAll}
                  onStrokeAdded={(stroke) => {
                    setBundles((prev) =>
                      prev.map((bundle) =>
                        bundle.page.id === b.page.id
                          ? { ...bundle, strokes: [...bundle.strokes, stroke] }
                          : bundle
                      )
                    );
                  }}
                  onStrokeRemoved={(strokeId) => {
                    setBundles((prev) =>
                      prev.map((bundle) =>
                        bundle.page.id === b.page.id
                          ? {
                              ...bundle,
                              strokes: bundle.strokes.filter((s) => s.id !== strokeId),
                            }
                          : bundle
                      )
                    );
                  }}
                  onRegisterUndo={(entry) => {
                    undoStackRef.current.push(entry);
                    redoStackRef.current = [];
                  }}
                  onTwoFingerTap={handleUndo}
                  onThreeFingerTap={handleRedo}
                  onFourFingerTap={
                    focusGestureEnabled ? () => setFocusMode((f) => !f) : undefined
                  }
                  applePencilOnly={applePencilOnly}
                  oneFingerScrollWithStylus={oneFingerScrollWithStylus}
                  ruler={isCurrentActive ? ruler : null}
                  rulerUnits={rulerUnits}
                  onRulerChange={setRuler}
                  onCloseRuler={() => setRuler(null)}
                  zoomBoxRegion={zoomViewOpen && isCurrentActive ? zoomBoxRegion : null}
                  onSelectZoomBoxPoint={(x, y) =>
                    setZoomBoxRegion((prev) => ({
                      ...prev,
                      x: Math.max(0, Math.min(b.page.width - prev.w, x - prev.w / 2)),
                      y: Math.max(0, Math.min(b.page.height - prev.h, y - prev.h / 2)),
                    }))
                  }
                />
              </div>
            );
          })}
          <div className="flex justify-center pb-12">
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await addPage(note.id);
                await loadAll();
              }}
            >
              + Add Page
            </Button>
          </div>
        </main>

        {splitNote && (
          <aside className="overflow-y-auto bg-surface/60 p-3 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="text-xs font-semibold text-text truncate">{splitNote.title}</span>
              <Button variant="ghost" size="sm" onClick={() => setSplitNoteId(null)}>
                Close
              </Button>
            </div>
            {splitBundles.map((b) => (
              <PageCanvas
                key={b.page.id}
                page={b.page}
                strokes={b.strokes}
                textBoxes={b.textBoxes}
                mediaObjects={b.mediaObjects}
                tapeMasks={b.tapeMasks}
                activeTool="hand"
                colorHex={colorHex}
                strokeWidth={strokeWidth}
                eraserMode={eraserMode}
                tapeWidth={tapeWidth}
                isRecording={false}
                recordingStartPerfMs={null}
                activeRecordingId={null}
                playbackMs={null}
                selectedStrokeIds={new Set()}
                onSelectStrokes={() => {}}
                onJumpAudio={() => {}}
                onDataChange={() => {}}
                onRegisterUndo={() => {}}
              />
            ))}
          </aside>
        )}
      </div>

      {/* Floating Zoom Controls Pill */}
      {!hideChrome && !zoomViewOpen && selectedStrokes.ids.size === 0 && (
        <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-30">
          <ZoomControls
            zoomScale={zoomScale}
            onZoomIn={() => updateZoom(zoomScale + 0.25)}
            onZoomOut={() => updateZoom(zoomScale - 0.25)}
            onResetZoom={() => updateZoom(1)}
            onFitWidth={fitToWidth}
            zoomViewOpen={zoomViewOpen}
            onToggleZoomView={() => setZoomViewOpen((p) => !p)}
          />
        </div>
      )}

      {/* S16 Magnified Zoom View Pane */}
      {zoomViewOpen && activeBundle && !hideChrome && (
        <ZoomViewPane
          page={activeBundle.page}
          strokes={activeBundle.strokes}
          region={zoomBoxRegion}
          onChangeRegion={setZoomBoxRegion}
          activeTool={activeTool}
          colorHex={colorHex}
          strokeWidth={strokeWidth}
          onCommitStroke={handleZoomViewCommit}
          onClose={() => setZoomViewOpen(false)}
        />
      )}

      <InsertMediaModal
        open={insertOpen}
        onClose={() => setInsertOpen(false)}
        onInsertImage={async (dataUrl) => {
          if (!activePage) return;
          await saveMediaObject({
            id: uuid(),
            pageId: activePage.id,
            type: "image",
            x: 80,
            y: 120,
            width: 240,
            height: 180,
            assetKey: null,
            dataUrl,
            metadata: {},
            audioRecordingId: null,
            audioTimestampMs: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
          await loadAll();
        }}
        onInsertStickyNote={async () => {
          if (!activePage) return;
          await saveMediaObject({
            id: uuid(),
            pageId: activePage.id,
            type: "sticky_note",
            x: 100,
            y: 140,
            width: 200,
            height: 120,
            assetKey: null,
            dataUrl: null,
            metadata: { text: "Key takeaway..." },
            audioRecordingId: null,
            audioTimestampMs: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
          await loadAll();
        }}
        onInsertSticker={async (emoji) => {
          if (!activePage) return;
          await saveMediaObject({
            id: uuid(),
            pageId: activePage.id,
            type: "sticker",
            x: 160,
            y: 160,
            width: 64,
            height: 64,
            assetKey: null,
            dataUrl: null,
            metadata: { emoji },
            audioRecordingId: null,
            audioTimestampMs: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
          await loadAll();
        }}
        onInsertWebClip={async (url, title) => {
          if (!activePage) return;
          await saveMediaObject({
            id: uuid(),
            pageId: activePage.id,
            type: "web_clip",
            x: 90,
            y: 160,
            width: 260,
            height: 68,
            assetKey: null,
            dataUrl: null,
            metadata: { url, title: title || url },
            audioRecordingId: null,
            audioTimestampMs: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
          await loadAll();
        }}
        onImportPdf={async (file, margin) => {
          try {
            const added = await importPdfToNote(note.id, file, margin);
            await loadAll();
            setToast({ variant: "success", message: `Added ${added.length} PDF pages.` });
          } catch {
            setToast({ variant: "danger", message: "Failed to import PDF." });
          }
        }}
      />

      <PageManagerModal
        open={pageMgrOpen}
        onClose={() => setPageMgrOpen(false)}
        pages={bundles.map((b) => b.page)}
        activePageId={activePage?.id ?? null}
        pdfOutlines={pdfOutlines}
        onJumpToPage={(pid) => {
          setActivePageId(pid);
          document.getElementById(`page-${pid}`)?.scrollIntoView({ behavior: "smooth" });
        }}
        onJumpToPageNumber={(pageNum) => {
          const target = bundles[pageNum - 1];
          if (target) {
            setActivePageId(target.page.id);
            document
              .getElementById(`page-${target.page.id}`)
              ?.scrollIntoView({ behavior: "smooth" });
          }
        }}
        onAddPage={async () => {
          await addPage(note.id);
          await loadAll();
        }}
        onMovePage={async (pid, dir) => {
          const idx = bundles.findIndex((b) => b.page.id === pid);
          const swapIdx = idx + dir;
          if (idx < 0 || swapIdx < 0 || swapIdx >= bundles.length) return;
          const ids = bundles.map((b) => b.page.id);
          [ids[idx], ids[swapIdx]] = [ids[swapIdx], ids[idx]];
          await reorderPages(note.id, ids);
          await loadAll();
        }}
        onDuplicatePage={async (p) => {
          await addPage(note.id, {
            pattern: p.pattern,
            paperColorHex: p.paperColorHex,
            marginMode: p.marginMode,
          });
          await loadAll();
        }}
        onRotatePage={async (p) => {
          const nextRot = ((p.rotation + 90) % 360) as 0 | 90 | 180 | 270;
          await updatePage(p.id, { rotation: nextRot });
          await loadAll();
        }}
        onToggleBookmark={async (p) => {
          await updatePage(p.id, { isBookmarked: !p.isBookmarked });
          await loadAll();
        }}
        onDeletePage={async (pid) => {
          await deletePage(note.id, pid);
          await loadAll();
        }}
      />

      {activePage && (
        <PaperTemplateModal
          open={paperOpen}
          onClose={() => setPaperOpen(false)}
          currentPattern={activePage.pattern as PaperPattern}
          currentColor={activePage.paperColorHex}
          currentMargin={activePage.marginMode as MarginMode}
          onApply={async (pattern, color, margin, applyAll) => {
            if (applyAll) {
              for (const b of bundles) {
                await updatePage(b.page.id, {
                  pattern,
                  paperColorHex: color,
                  marginMode: margin,
                });
              }
            } else {
              await updatePage(activePage.id, {
                pattern,
                paperColorHex: color,
                marginMode: margin,
              });
            }
            await loadAll();
          }}
        />
      )}

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        onExport={async (format: ExportFormat, opts) => {
          const { blob, filename } = await exportNote(note, format, opts);
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = filename;
          a.click();
          URL.revokeObjectURL(url);
          setToast({ variant: "success", message: `Exported ${filename}` });
        }}
      />

      <SplitNoteModal
        open={splitOpen}
        onClose={() => setSplitOpen(false)}
        notes={allNotes}
        currentNoteId={note.id}
        onSelectSecondNote={setSplitNoteId}
      />

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm">
          <Toast
            variant={toast.variant}
            message={toast.message}
            onDismiss={() => setToast(null)}
          />
        </div>
      )}
    </div>
  );
}
