"use client";

import React, { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Camera,
  Copy,
  Download,
  FilePlus,
  Globe,
  Image as ImageIcon,
  RotateCw,
  Smile,
  StickyNote,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { SearchInput } from "@/components/ui/SearchInput";
import type { ExportFormat } from "@/lib/data/export";
import type { MarginMode, Note, Page, PaperPattern, PdfOutlineItem } from "@/lib/data/types";

export function InsertMediaModal({
  open,
  onClose,
  onInsertImage,
  onInsertStickyNote,
  onInsertSticker,
  onInsertWebClip,
  onImportPdf,
}: {
  open: boolean;
  onClose: () => void;
  onInsertImage: (dataUrl: string) => void;
  onInsertStickyNote: () => void;
  onInsertSticker: (emoji: string) => void;
  onInsertWebClip?: (url: string, title: string) => void;
  onImportPdf: (file: File, margin: MarginMode) => void;
}) {
  const imgRef = useRef<HTMLInputElement>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);
  const [pdfMargin, setPdfMargin] = useState<MarginMode>("standard");
  const [scanDataUrl, setScanDataUrl] = useState<string | null>(null);
  const [crop, setCrop] = useState({ top: 5, right: 5, bottom: 5, left: 5 });
  const [scanningPdf, setScanningPdf] = useState(false);
  const [webClipMode, setWebClipMode] = useState(false);
  const [clipUrl, setClipUrl] = useState("");
  const [clipTitle, setClipTitle] = useState("");

  const readAsDataUrl = (file: File, forScan = false) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        if (forScan) {
          setScanDataUrl(reader.result);
          setCrop({ top: 5, right: 5, bottom: 5, left: 5 });
        } else {
          onInsertImage(reader.result);
          onClose();
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveScanAsPdf = async () => {
    if (!scanDataUrl) return;
    setScanningPdf(true);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Image load failed"));
        img.src = scanDataUrl;
      });
      const sx = (crop.left / 100) * img.width;
      const sy = (crop.top / 100) * img.height;
      const sw = Math.max(20, ((100 - crop.left - crop.right) / 100) * img.width);
      const sh = Math.max(20, ((100 - crop.top - crop.bottom) / 100) * img.height);

      const canvas = document.createElement("canvas");
      canvas.width = Math.round(sw);
      canvas.height = Math.round(sh);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({
        orientation: sw > sh ? "landscape" : "portrait",
        unit: "px",
        format: [canvas.width, canvas.height],
      });
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, canvas.width, canvas.height);
      const pdfBlob = pdf.output("blob");
      const pdfFile = new File([pdfBlob], "scanned-document.pdf", { type: "application/pdf" });
      onImportPdf(pdfFile, pdfMargin);
      setScanDataUrl(null);
      onClose();
    } finally {
      setScanningPdf(false);
    }
  };

  return (
    <ModalSheet open={open} onClose={onClose} title="Insert Media & Files" size="sm">
      <div className="space-y-3">
        <input
          ref={imgRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) readAsDataUrl(f);
          }}
        />
        <input
          ref={scanRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) readAsDataUrl(f, true);
          }}
        />
        <input
          ref={pdfRef}
          type="file"
          accept="application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              onImportPdf(f, pdfMargin);
              onClose();
            }
          }}
        />

        {webClipMode ? (
          <div className="space-y-3">
            <p className="text-xs font-medium text-text">Add Web Clip Card</p>
            <input
              type="url"
              placeholder="https://example.com"
              value={clipUrl}
              onChange={(e) => setClipUrl(e.target.value)}
              className="h-9 w-full rounded-md border border-border-input bg-bg px-3 text-xs text-text"
            />
            <input
              type="text"
              placeholder="Label (optional)"
              value={clipTitle}
              onChange={(e) => setClipTitle(e.target.value)}
              className="h-9 w-full rounded-md border border-border-input bg-bg px-3 text-xs text-text"
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setWebClipMode(false)}>
                Back
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  if (!clipUrl.trim()) return;
                  onInsertWebClip?.(clipUrl.trim(), clipTitle.trim());
                  setClipUrl("");
                  setClipTitle("");
                  setWebClipMode(false);
                  onClose();
                }}
              >
                Insert Clip
              </Button>
            </div>
          </div>
        ) : scanDataUrl ? (
          <div className="space-y-3">
            <p className="text-xs font-medium text-text">Adjust Document Crop Edges (%)</p>
            <div className="relative overflow-hidden rounded-sm border border-border bg-canvas-bg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={scanDataUrl} alt="Scan preview" className="w-full max-h-56 object-contain" />
              <div
                className="pointer-events-none absolute border-2 border-accent bg-accent/10"
                style={{
                  top: `${crop.top}%`,
                  right: `${crop.right}%`,
                  bottom: `${crop.bottom}%`,
                  left: `${crop.left}%`,
                }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {(["top", "bottom", "left", "right"] as const).map((edge) => (
                <label key={edge} className="flex items-center justify-between gap-2">
                  <span className="capitalize text-text-muted">{edge}</span>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    value={crop[edge]}
                    onChange={(e) => setCrop((c) => ({ ...c, [edge]: Number(e.target.value) }))}
                    className="w-24 accent-accent"
                  />
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setScanDataUrl(null)}>
                Back
              </Button>
              <Button variant="primary" size="sm" loading={scanningPdf} onClick={handleSaveScanAsPdf}>
                Save as PDF Page
              </Button>
            </div>
          </div>
        ) : (
          <>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => imgRef.current?.click()}>
            <ImageIcon className="h-4 w-4" />
            <span>Photo</span>
          </Button>
          <Button variant="secondary" onClick={() => scanRef.current?.click()}>
            <Camera className="h-4 w-4" />
            <span>Scan Doc</span>
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              onInsertStickyNote();
              onClose();
            }}
          >
            <StickyNote className="h-4 w-4" />
            <span>Sticky Note</span>
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              onInsertSticker("⭐");
              onClose();
            }}
          >
            <Smile className="h-4 w-4" />
            <span>Sticker</span>
          </Button>
          {onInsertWebClip && (
            <Button
              variant="secondary"
              className="col-span-2"
              onClick={() => setWebClipMode(true)}
            >
              <Globe className="h-4 w-4" />
              <span>Web Clip Link</span>
            </Button>
          )}
        </div>

        <div className="border-t border-border pt-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-text">Import PDF Margins</span>
            <select
              value={pdfMargin}
              onChange={(e) => setPdfMargin(e.target.value as MarginMode)}
              className="rounded-sm border border-border-input bg-bg px-2 py-1 text-xs"
            >
              <option value="standard">Standard</option>
              <option value="narrow">Narrow</option>
            </select>
          </div>
          <Button variant="primary" className="w-full" onClick={() => pdfRef.current?.click()}>
            <Upload className="h-4 w-4" />
            <span>Import PDF Document</span>
          </Button>
        </div>
          </>
        )}
      </div>
    </ModalSheet>
  );
}

export function PageManagerModal({
  open,
  onClose,
  pages,
  activePageId,
  pdfOutlines = [],
  onJumpToPage,
  onJumpToPageNumber,
  onAddPage,
  onMovePage,
  onDuplicatePage,
  onRotatePage,
  onToggleBookmark,
  onDeletePage,
}: {
  open: boolean;
  onClose: () => void;
  pages: Page[];
  activePageId: string | null;
  pdfOutlines?: PdfOutlineItem[];
  onJumpToPage: (pageId: string) => void;
  onJumpToPageNumber?: (pageNumber: number) => void;
  onAddPage: () => void;
  onMovePage: (pageId: string, dir: -1 | 1) => void;
  onDuplicatePage: (page: Page) => void;
  onRotatePage: (page: Page) => void;
  onToggleBookmark: (page: Page) => void;
  onDeletePage: (pageId: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const [tab, setTab] = useState<"all" | "bookmarks" | "outline">("all");
  const filtered = pages.filter((p) => {
    if (tab === "bookmarks" && !p.isBookmarked) return false;
    return filter.trim() ? `page ${p.pageIndex + 1}`.includes(filter.toLowerCase()) : true;
  });

  return (
    <ModalSheet open={open} onClose={onClose} title={`Page Manager (${pages.length})`} size="lg">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-border bg-surface p-0.5 text-xs">
            {(
              [
                { id: "all", label: "Pages" },
                { id: "bookmarks", label: "Bookmarks" },
                { id: "outline", label: `Outline (${pdfOutlines.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={[
                  "rounded-sm px-2.5 py-1 font-medium",
                  tab === t.id ? "bg-surface-elevated text-accent shadow-card" : "text-text-muted",
                ].join(" ")}
              >
                {t.label}
              </button>
            ))}
          </div>
          <SearchInput
            value={filter}
            onChange={setFilter}
            placeholder="Filter pages (e.g. Page 2)..."
            size="sm"
            className="flex-1 min-w-[140px]"
          />
          <Button variant="primary" size="sm" onClick={onAddPage}>
            <FilePlus className="h-4 w-4" />
            <span>Add Page</span>
          </Button>
        </div>

        {tab === "outline" ? (
          pdfOutlines.length === 0 ? (
            <p className="rounded-md border border-dashed border-border py-8 text-center text-xs text-text-muted">
              No PDF table of contents found in this note.
            </p>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-border rounded-md border border-border">
              {pdfOutlines.map((item, idx) => (
                <button
                  key={`${item.title}-${idx}`}
                  type="button"
                  onClick={() => {
                    onJumpToPageNumber?.(item.pageNumber);
                    onClose();
                  }}
                  style={{ paddingLeft: `${12 + item.depth * 14}px` }}
                  className="flex w-full items-center justify-between pr-3 py-2 text-left text-xs hover:bg-surface-hover"
                >
                  <span className="truncate font-medium text-text">{item.title}</span>
                  <span className="ml-2 shrink-0 font-mono text-text-muted">
                    p.{item.pageNumber}
                  </span>
                </button>
              ))}
            </div>
          )
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {filtered.map((p) => (
              <div
                key={p.id}
                className={[
                  "rounded-md border p-2 transition-colors",
                  activePageId === p.id ? "border-accent bg-accent-soft/40" : "border-border bg-surface",
                ].join(" ")}
              >
                <button
                  type="button"
                  onClick={() => {
                    onJumpToPage(p.id);
                    onClose();
                  }}
                  className="flex h-24 w-full items-center justify-center rounded-sm border border-border bg-bg text-xs font-medium text-text-muted"
                  style={{ backgroundColor: p.paperColorHex }}
                >
                  Page {p.pageIndex + 1}
                </button>
                <div className="mt-2 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      aria-label="Move up"
                      onClick={() => onMovePage(p.id, -1)}
                      className="rounded-sm p-1 text-text-muted hover:bg-surface-hover"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Move down"
                      onClick={() => onMovePage(p.id, 1)}
                      className="rounded-sm p-1 text-text-muted hover:bg-surface-hover"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Duplicate page"
                      onClick={() => onDuplicatePage(p)}
                      className="rounded-sm p-1 text-text-muted hover:bg-surface-hover"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Rotate page"
                      onClick={() => onRotatePage(p)}
                      className="rounded-sm p-1 text-text-muted hover:bg-surface-hover"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      aria-label="Bookmark page"
                      onClick={() => onToggleBookmark(p)}
                      className="rounded-sm p-1 text-text-muted hover:bg-surface-hover"
                    >
                      <Bookmark
                        className={`h-3.5 w-3.5 ${p.isBookmarked ? "fill-accent text-accent" : ""}`}
                      />
                    </button>
                    {pages.length > 1 && (
                      <button
                        type="button"
                        aria-label="Delete page"
                        onClick={() => onDeletePage(p.id)}
                        className="rounded-sm p-1 text-text-muted hover:bg-surface-hover hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </ModalSheet>
  );
}

export function PaperTemplateModal({
  open,
  onClose,
  currentPattern,
  currentColor,
  currentMargin,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  currentPattern: PaperPattern;
  currentColor: string;
  currentMargin: MarginMode;
  onApply: (
    pattern: PaperPattern,
    colorHex: string,
    margin: MarginMode,
    applyAll?: boolean
  ) => void;
}) {
  const [pattern, setPattern] = useState<PaperPattern>(currentPattern);
  const [color, setColor] = useState(currentColor);
  const [margin, setMargin] = useState<MarginMode>(currentMargin);
  const [applyAll, setApplyAll] = useState(false);

  const paperColors = ["#ffffff", "#fdfbf7", "#f3f4f6", "#fef9c3", "#1e293b"];

  return (
    <ModalSheet open={open} onClose={onClose} title="Paper & Templates" size="sm">
      <div className="space-y-4">
        <div>
          <p className="text-xs font-medium text-text mb-1.5">Pattern</p>
          <div className="grid grid-cols-2 gap-2">
            {(["blank", "ruled", "grid", "dot"] as const).map((pt) => (
              <button
                key={pt}
                type="button"
                onClick={() => setPattern(pt)}
                className={[
                  "rounded-md border py-2 text-xs font-medium capitalize",
                  pattern === pt
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border text-text-muted",
                ].join(" ")}
              >
                {pt}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-medium text-text mb-1.5">Paper Color</p>
          <div className="flex gap-2">
            {paperColors.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Paper ${hex}`}
                onClick={() => setColor(hex)}
                className={[
                  "h-8 w-8 rounded-full border",
                  color === hex ? "ring-2 ring-accent ring-offset-1 border-text" : "border-border",
                ].join(" ")}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-medium text-text mb-1.5">Margins</p>
          <div className="grid grid-cols-2 gap-2">
            {(["standard", "narrow"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMargin(m)}
                className={[
                  "rounded-md border py-1.5 text-xs font-medium capitalize",
                  margin === m
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border text-text-muted",
                ].join(" ")}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center justify-between text-xs text-text cursor-pointer">
          <span>Apply to all pages in this note</span>
          <input
            type="checkbox"
            checked={applyAll}
            onChange={(e) => setApplyAll(e.target.checked)}
          />
        </label>

        <Button
          variant="primary"
          className="w-full"
          onClick={() => {
            onApply(pattern, color, margin, applyAll);
            onClose();
          }}
        >
          {applyAll ? "Apply to All Pages" : "Apply to Current Page"}
        </Button>
      </div>
    </ModalSheet>
  );
}

export function ExportModal({
  open,
  onClose,
  onExport,
}: {
  open: boolean;
  onClose: () => void;
  onExport: (format: ExportFormat, opts: { includePaper: boolean; includeAudio: boolean }) => Promise<void>;
}) {
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [includePaper, setIncludePaper] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [busy, setBusy] = useState(false);

  return (
    <ModalSheet open={open} onClose={onClose} title="Export & Share" size="sm">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { id: "pdf", label: "PDF" },
              { id: "png", label: "Images (PNG)" },
              { id: "rtf", label: "Rich Text (RTF)" },
              { id: "archive", label: ".folionote Archive" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFormat(f.id)}
              className={[
                "rounded-md border py-2 text-xs font-medium",
                format === f.id
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-border text-text-muted",
              ].join(" ")}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includePaper}
              onChange={(e) => setIncludePaper(e.target.checked)}
            />
            <span>Include paper template</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeAudio}
              onChange={(e) => setIncludeAudio(e.target.checked)}
            />
            <span>Include audio recordings (archive)</span>
          </label>
        </div>

        <Button
          variant="primary"
          className="w-full"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onExport(format, { includePaper, includeAudio });
              onClose();
            } finally {
              setBusy(false);
            }
          }}
        >
          <Download className="h-4 w-4" />
          <span>Download Export</span>
        </Button>
      </div>
    </ModalSheet>
  );
}

export function SplitNoteModal({
  open,
  onClose,
  notes,
  currentNoteId,
  onSelectSecondNote,
}: {
  open: boolean;
  onClose: () => void;
  notes: Note[];
  currentNoteId: string;
  onSelectSecondNote: (noteId: string | null) => void;
}) {
  return (
    <ModalSheet open={open} onClose={onClose} title="Multi-Note Split View" size="sm">
      <div className="space-y-2">
        <p className="text-xs text-text-muted">
          Choose a second note to view side-by-side (or stacked on mobile).
        </p>
        <div className="max-h-64 overflow-y-auto divide-y divide-border rounded-md border border-border">
          {notes
            .filter((n) => n.id !== currentNoteId)
            .map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  onSelectSecondNote(n.id);
                  onClose();
                }}
                className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm hover:bg-surface-hover"
              >
                <span className="truncate font-medium text-text">{n.title}</span>
              </button>
            ))}
        </div>
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => {
            onSelectSecondNote(null);
            onClose();
          }}
        >
          Close Split View
        </Button>
      </div>
    </ModalSheet>
  );
}
