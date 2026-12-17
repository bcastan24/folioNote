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
  listAudioRecordings,
  listMediaObjects,
  listNotes,
  listPages,
  listStrokes,
  listTapeMasks,
  listTextBoxes,
  reorderPages,
  saveMediaObject,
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
  Stroke,
  TapeMask,
  TextBox,
  ToolType,
} from "@/lib/data/types";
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
  const [loading, setLoading] = useState(true);

  const [activeTool, setActiveTool] = useState<ToolType>("pen");
  const [colorHex, setColorHex] = useState("#14171c");
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [eraserMode, setEraserMode] = useState<EraserMode>("whole");
  const [tapeWidth, setTapeWidth] = useState(180);
  const [focusMode, setFocusMode] = useState(false);
  const [applePencilOnly, setApplePencilOnly] = useState(false);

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
    const [n, notesList, pages, recs] = await Promise.all([
      getNote(noteId),
      listNotes(false),
      listPages(noteId),
      listAudioRecordings(noteId),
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
    if (recs.length > 0 && !activeRecordingId) {
      setActiveRecordingId(recs[0].id);
    }
    setLoading(false);
  }, [noteId, activeRecordingId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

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
      await loadAll();
      return;
    }
    if (action === "recolor") {
      const nextHex = overrideColorHex ?? colorHex;
      for (const s of chosen) {
        await saveStroke({ ...s, colorHex: nextHex, updatedAt: new Date().toISOString() });
      }
      setRecolorOpen(false);
      setSelectedStrokes({ pageId: "", ids: new Set() });
      await loadAll();
      return;
    }
    if (action === "duplicate") {
      const newIds = new Set<string>();
      for (const s of chosen) {
        const newId = uuid();
        newIds.add(newId);
        const shifted = s.points.map((p) => ({ ...p, x: p.x + 28, y: p.y + 28 }));
        await saveStroke({
          ...s,
          id: newId,
          points: shifted,
          bbox: [s.bbox[0] + 28, s.bbox[1] + 28, s.bbox[2] + 28, s.bbox[3] + 28],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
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

  const firstPage = bundles[0]?.page;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas-bg">
      {!focusMode && (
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
              onClick={() => setApplePencilOnly((p) => !p)}
              aria-pressed={applePencilOnly}
              aria-label="Apple Pencil palm rejection"
              title={applePencilOnly ? "Palm Rejection ON (Apple Pencil only)" : "Palm Rejection OFF (Finger + Pencil)"}
              className="px-2 text-xs"
            >
              <PenLine className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{applePencilOnly ? "Pencil Only" : "Finger + Pen"}</span>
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
              onClick={() => setFocusMode(true)}
              aria-label="Focus mode"
            >
              <Maximize2 className="h-4 w-4" />
            </Button>
          </div>
        </header>
      )}

      {!focusMode && (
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

      <div
        className={[
          "relative z-20 flex items-center justify-center bg-canvas-bg/80 backdrop-blur-sm",
          focusMode ? "pt-[env(safe-area-inset-top)]" : "",
        ].join(" ")}
      >
        <ToolboxBar
          activeTool={activeTool}
          onSelectTool={setActiveTool}
          colorHex={colorHex}
          onChangeColor={setColorHex}
          strokeWidth={strokeWidth}
          onChangeWidth={setStrokeWidth}
          eraserMode={eraserMode}
          onChangeEraserMode={setEraserMode}
          tapeWidth={tapeWidth}
          onChangeTapeWidth={setTapeWidth}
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
        <main className="overflow-y-auto p-3 sm:p-6 space-y-6">
          {bundles.map((b) => (
            <div key={b.page.id} id={`page-${b.page.id}`}>
              <PageCanvas
                page={b.page}
                strokes={b.strokes}
                textBoxes={b.textBoxes}
                mediaObjects={b.mediaObjects}
                tapeMasks={b.tapeMasks}
                activeTool={activeTool}
                colorHex={colorHex}
                strokeWidth={strokeWidth}
                eraserMode={eraserMode}
                tapeWidth={tapeWidth}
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
                applePencilOnly={applePencilOnly}
                onPenDetected={() => setApplePencilOnly(true)}
              />
            </div>
          ))}
          <div className="flex justify-center pb-8">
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

      <InsertMediaModal
        open={insertOpen}
        onClose={() => setInsertOpen(false)}
        onInsertImage={async (dataUrl) => {
          if (!firstPage) return;
          await saveMediaObject({
            id: uuid(),
            pageId: firstPage.id,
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
          if (!firstPage) return;
          await saveMediaObject({
            id: uuid(),
            pageId: firstPage.id,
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
          if (!firstPage) return;
          await saveMediaObject({
            id: uuid(),
            pageId: firstPage.id,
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
        activePageId={firstPage?.id ?? null}
        onJumpToPage={(pid) => {
          document.getElementById(`page-${pid}`)?.scrollIntoView({ behavior: "smooth" });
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

      {firstPage && (
        <PaperTemplateModal
          open={paperOpen}
          onClose={() => setPaperOpen(false)}
          currentPattern={firstPage.pattern as PaperPattern}
          currentColor={firstPage.paperColorHex}
          currentMargin={firstPage.marginMode as MarginMode}
          onApply={async (pattern, color, margin) => {
            await updatePage(firstPage.id, {
              pattern,
              paperColorHex: color,
              marginMode: margin,
            });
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
