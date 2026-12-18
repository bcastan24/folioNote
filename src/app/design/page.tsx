"use client";

import React, { useState } from "react";
import { PenTool, Highlighter, Eraser, Lasso, Mic, FileText, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { Toast } from "@/components/ui/Toast";
import { ZoomControls } from "@/components/editor/ZoomControls";
import { RulerOverlay } from "@/components/editor/RulerOverlay";

export default function DesignShowcasePage() {
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [activeTool, setActiveTool] = useState("pen");
  const [zoomScale, setZoomScale] = useState(1);
  const [zoomViewOpen, setZoomViewOpen] = useState(false);
  const [ruler, setRuler] = useState({ rx: 220, ry: 56, angleDeg: 0 });

  return (
    <main className="mx-auto max-w-4xl space-y-8 p-6">
      <header className="border-b border-border pb-4">
        <h1 className="text-2xl font-bold text-text">FolioNote Design System</h1>
        <p className="mt-1 text-sm text-text-muted">
          Isolated primitive showcase built from replica/design/tokens.json (0 WCAG AA failures).
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-text">Buttons</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary">Primary Action</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Delete</Button>
          <Button variant="primary" loading>
            Saving
          </Button>
          <Button variant="icon" aria-label="Add item">
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-text">Search Input</h2>
        <SearchInput value={search} onChange={setSearch} className="max-w-sm" />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-text">Toolbox Pill</h2>
        <div
          role="toolbar"
          aria-label="Drawing tools"
          className="inline-flex items-center gap-1 rounded-pill border border-border bg-surface-elevated p-1.5 shadow-pop"
        >
          {[
            { id: "pen", label: "Pen", icon: PenTool },
            { id: "highlighter", label: "Highlighter", icon: Highlighter },
            { id: "eraser", label: "Eraser", icon: Eraser },
            { id: "lasso", label: "Lasso", icon: Lasso },
            { id: "mic", label: "Record", icon: Mic },
          ].map(({ id, label, icon: Icon }) => {
            const active = activeTool === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                aria-label={label}
                onClick={() => setActiveTool(id)}
                className={[
                  "flex h-9 w-9 items-center justify-center rounded-pill transition-colors duration-fast",
                  active
                    ? "bg-accent-soft text-accent"
                    : "text-text-muted hover:bg-surface-hover hover:text-text",
                ].join(" ")}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-text">Note Card & Modal Sheet</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-md border border-border bg-surface-elevated p-4 shadow-card">
            <div className="mb-3 flex h-24 items-center justify-center rounded-sm bg-canvas-bg text-text-muted">
              <FileText className="h-8 w-8" />
            </div>
            <p className="font-medium text-text">Physics 101 — Lecture 4</p>
            <p className="text-xs text-text-muted">Updated 2 hours ago · 4 pages</p>
          </div>
          <div className="flex items-center">
            <Button variant="secondary" onClick={() => setModalOpen(true)}>
              Open Modal Sheet
            </Button>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-text">Zoom Pill &amp; Ruler Overlay</h2>
        <div className="flex flex-wrap items-center gap-4">
          <ZoomControls
            zoomScale={zoomScale}
            onZoomIn={() => setZoomScale((z) => Math.min(4, +(z + 0.25).toFixed(2)))}
            onZoomOut={() => setZoomScale((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
            onResetZoom={() => setZoomScale(1)}
            onFitWidth={() => setZoomScale(1)}
            zoomViewOpen={zoomViewOpen}
            onToggleZoomView={() => setZoomViewOpen((p) => !p)}
          />
        </div>
        <div className="relative h-28 w-full max-w-md overflow-hidden rounded-md border border-border bg-surface-elevated">
          <RulerOverlay
            ruler={ruler}
            pageWidth={440}
            pageHeight={112}
            units="metric"
            onChange={setRuler}
            onClose={() => setRuler({ rx: 220, ry: 56, angleDeg: 0 })}
          />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-text">Toasts</h2>
        <div className="space-y-2 max-w-md">
          <Toast variant="info" message="Saved locally to IndexedDB." />
          <Toast variant="success" message="Rust/WASM ink engine ready." />
          <Toast variant="warning" message="Microphone permission needed to record audio." />
          <Toast variant="danger" message="Passcode incorrect. Try again." />
        </div>
      </section>

      <ModalSheet open={modalOpen} onClose={() => setModalOpen(false)} title="Folder Options">
        <p className="text-sm text-text-muted">
          Responsive sheet: bottom sheet on 390px mobile, centered modal on 1440px desktop.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setModalOpen(false)}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => setModalOpen(false)}>
            Done
          </Button>
        </div>
      </ModalSheet>
    </main>
  );
}
