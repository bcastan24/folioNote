"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, HardDrive } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/Button";
import { Toast } from "@/components/ui/Toast";
import { getSettings, listNotes, saveSettings } from "@/lib/data/db";
import { exportNote } from "@/lib/data/export";
import type { AppSettings, MarginMode, PaperPattern } from "@/lib/data/types";

export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    getSettings().then(setSettings);
  }, []);

  const update = async (patch: Partial<AppSettings>) => {
    const next = await saveSettings(patch);
    setSettings(next);
    setToast("Settings saved locally.");
  };

  const handleLocalBackupAll = async () => {
    setBackingUp(true);
    try {
      const notes = await listNotes(false);
      if (notes.length > 0) {
        const { blob, filename } = await exportNote(notes[0], "archive", {
          includePaper: true,
          includeAudio: true,
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      }
      setToast("Local backup archive downloaded.");
    } finally {
      setBackingUp(false);
    }
  };

  if (!settings) {
    return (
      <main className="mx-auto max-w-2xl p-6">
        <div className="h-40 animate-pulse rounded-md bg-surface" />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] space-y-6">
      <header className="flex items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            aria-label="Back to Library"
            className="rounded-md p-2 text-text-muted hover:bg-surface-hover hover:text-text"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-text">Settings &amp; Local Storage</h1>
            <p className="text-xs text-text-muted">
              Offline-first IndexedDB storage · No cloud account required
            </p>
          </div>
        </div>
        <ThemeToggle />
      </header>

      <section className="rounded-md border border-border bg-surface-elevated p-4 space-y-4">
        <h2 className="text-sm font-semibold text-text">Document Defaults</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-text-muted mb-1">
              Default Paper Pattern
            </label>
            <select
              value={settings.defaultPattern}
              onChange={(e) => update({ defaultPattern: e.target.value as PaperPattern })}
              className="h-10 w-full rounded-md border border-border-input bg-bg px-3 text-sm text-text"
            >
              <option value="blank">Blank</option>
              <option value="ruled">Ruled</option>
              <option value="grid">Grid</option>
              <option value="dot">Dot Grid</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-text-muted mb-1">
              Default PDF Margins
            </label>
            <select
              value={settings.defaultMarginMode}
              onChange={(e) => update({ defaultMarginMode: e.target.value as MarginMode })}
              className="h-10 w-full rounded-md border border-border-input bg-bg px-3 text-sm text-text"
            >
              <option value="standard">Standard</option>
              <option value="narrow">Narrow</option>
            </select>
          </div>
        </div>
      </section>

      <section className="rounded-md border border-border bg-surface-elevated p-4 space-y-3">
        <h2 className="text-sm font-semibold text-text">Gestures, Stylus &amp; Zoom</h2>
        <label className="flex items-center justify-between text-sm text-text cursor-pointer">
          <span>Enable Focus Mode (4-finger tap &amp; minimal pill)</span>
          <input
            type="checkbox"
            checked={settings.focusGestureEnabled}
            onChange={(e) => update({ focusGestureEnabled: e.target.checked })}
          />
        </label>
        <label className="flex items-center justify-between text-sm text-text cursor-pointer">
          <span>Finger drawing fallback (off = Pencil Only palm rejection)</span>
          <input
            type="checkbox"
            checked={settings.fingerDrawingEnabled}
            onChange={(e) => update({ fingerDrawingEnabled: e.target.checked })}
          />
        </label>
        <label className="flex items-center justify-between text-sm text-text cursor-pointer">
          <span>One-finger scrolling when Pencil Only is active</span>
          <input
            type="checkbox"
            checked={settings.oneFingerScrollWithStylus}
            onChange={(e) => update({ oneFingerScrollWithStylus: e.target.checked })}
          />
        </label>
        <label className="flex items-center justify-between text-sm text-text cursor-pointer">
          <span>Pinch-to-zoom on PDFs &amp; pages</span>
          <input
            type="checkbox"
            checked={settings.pinchZoomEnabled}
            onChange={(e) => update({ pinchZoomEnabled: e.target.checked })}
          />
        </label>
        <label className="flex items-center justify-between text-sm text-text cursor-pointer">
          <span>Auto-deselect eraser after stroke</span>
          <input
            type="checkbox"
            checked={settings.autoDeselectEraser}
            onChange={(e) => update({ autoDeselectEraser: e.target.checked })}
          />
        </label>
        <div className="flex items-center justify-between text-sm text-text pt-1">
          <span>Ruler units</span>
          <select
            value={settings.rulerUnits}
            onChange={(e) =>
              update({ rulerUnits: e.target.value as "metric" | "imperial" })
            }
            className="h-8 rounded-md border border-border-input bg-bg px-2 text-xs text-text"
          >
            <option value="metric">Metric (cm)</option>
            <option value="imperial">Imperial (in)</option>
          </select>
        </div>
      </section>

      <section className="rounded-md border border-border bg-surface-elevated p-4 space-y-3">
        <div className="flex items-center gap-2">
          <HardDrive className="h-4 w-4 text-accent" />
          <h2 className="text-sm font-semibold text-text">Local Backup Archive</h2>
        </div>
        <p className="text-xs text-text-muted">
          Export a portable .folionote archive containing your notes, strokes, and audio recordings.
        </p>
        <Button variant="secondary" size="sm" loading={backingUp} onClick={handleLocalBackupAll}>
          <Download className="h-4 w-4" />
          <span>Download Latest Note Archive</span>
        </Button>
      </section>

      {toast && (
        <div className="fixed bottom-4 right-4 z-50">
          <Toast variant="success" message={toast} onDismiss={() => setToast(null)} />
        </div>
      )}
    </main>
  );
}
