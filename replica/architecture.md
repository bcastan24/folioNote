# Architecture: FolioNote (Upgrade Plan on Rust/WASM + IndexedDB Foundation)

## Stack (Preserved & Hardened)

| layer | choice | why |
| --- | --- | --- |
| web / mobile shell | Next.js 15 (`output: "export"`) + React 19 + TypeScript + Capacitor 9 (`ios/`) | Single static bundle (`out/`) runs offline in mobile Safari/PWA and inside iOS `WKWebView` via Capacitor |
| styling | Tailwind CSS + CSS custom properties (`src/app/globals.css`, `replica/design/tokens.json`) | Token-driven light/dark UI while keeping paper pages crisp and responsive from `390px` to desktop |
| compute core | Rust crate (`crates/ink-engine/src/lib.rs`) compiled to `wasm32-unknown-unknown` (`public/wasm/ink_engine.wasm`) | Zero-JS-dependency native-speed geometry: stroke smoothing, decimation, dashed/dotted styles, shape snapping, clean eraser splitting, hit-testing, and in-memory search |
| database | Local-first IndexedDB (`folionote_local_v1`, `idb` wrapper in `src/lib/data/db.ts`) + `replica/schema.sql` | Zero-latency offline persistence with structured object stores and binary blob storage, no backend required |
| PDF & OCR | `pdfjs-dist` (`src/lib/data/pdfImport.ts`) + `tesseract.js` (`src/lib/ocr/handwritingOcr.ts`) + `jspdf`/`jszip` (`src/lib/data/export.ts`) | Client-side PDF rendering, text/outline extraction, handwriting OCR, and full-fidelity PDF/PNG/archive export |
| audio | Web Audio API + `MediaRecorder` (`src/components/editor/AudioBar.tsx`) | Real-time mic level meter, timestamped audio sync, and `0.7x–2.0x` replay |
| auth / lock | Local WebCrypto PBKDF2 passcode hash per locked folder (`src/lib/data/db.ts`) | Offline folder locking without external auth servers |

---

## Foundation Audit: Root Causes of Current Bugs & Missing Core Features

### 1. Why Stylus Strokes Drop (With or Without Palm Resting) While Finger Works (`src/components/editor/PageCanvas.tsx`, `src/components/editor/NoteEditorClient.tsx`)

1. **Passive React `onTouchStart` / `onTouchEnd` listeners fail to stop WebKit Scribble & gesture recognizers (`PageCanvas.tsx:819-873, 910-917`)**:
   - React attaches JSX `onTouchStart` / `onTouchMove` as passive listeners by default. Calling `e.preventDefault()` when `touchType === "stylus"` silently fails in iOS Safari / `WKWebView`.
   - As a result, iOS **Apple Pencil Scribble**, long-press lookup, and `<main className="overflow-y-auto">` pan recognizers intercept stylus touches (especially short/fast strokes like dots, crosses, or consecutive letters) and emit `pointercancel`, whereas finger touches are not intercepted by Pencil Scribble.
2. **Broken palm/stylus arbitration & `pointercancel` handling (`PageCanvas.tsx:400-502, 651-666, 921`)**:
   - `applePencilOnly` defaults to `false` (`NoteEditorClient.tsx:97`) and ignores `settings.fingerDrawingEnabled` saved in IndexedDB (`src/lib/data/db.ts:120`).
   - When a palm rests on the screen before the stylus lands, `pointerdown (touch)` sets `drawingRef = true` and binds `activePointerIdRef` to the palm. When the stylus lifts between letters (`activePointerTypeRef` resets to `null` at line 654) while the palm remains down, shifting palm contacts (`directTouches.length >= 2`) trigger `suppressStrokeRef = true` and cancel strokes.
   - Conversely, when `applePencilOnly` IS enabled, `touch-none` on `activeCanvasRef` (line 923) **blocks 1-finger scrolling completely** instead of allowing 1-finger scroll + stylus write as in Notability.
   - `onPointerCancel={handlePointerUp}` (line 921) treats OS-cancelled touches/pens identically to finished strokes, and `window.addEventListener("pointerup", onWinUp)` (lines 500-501) is not reliably removed when `canvas.onPointerUp` fires first.
3. **DOM overlays intercept stylus strokes (`PageCanvas.tsx:929-1232`)**:
   - `TextBox` (`z-10`), `MediaObject` (`z-10`), and `TapeMask` (`z-20`) sit above `activeCanvasRef`. Any stylus stroke starting over a text box, sticky note, image, or tape mask is captured by the HTML element instead of the ink canvas.
4. **Main-thread contention on 120–240Hz stylus streams (`PageCanvas.tsx:387, 587, 640, 760`)**:
   - `handlePointerDown`, `handlePointerMove`, and `handlePointerUp` are declared `async` (awaiting IndexedDB inside pointer handlers), call `getBoundingClientRect()` on every `pointermove` (forcing layout reflow), and invoke WASM `smoothStrokeRibbon()` synchronously on every event without `requestAnimationFrame` batching.
   - On `pointerup` (lines 739, 761, 787), `currentPointsRef` is cleared and `redrawActiveLayer()` runs before React commits `onStrokeAdded` -> `useEffect` -> `redrawSavedInk()`, causing brief stroke disappearance/flicker.

### 2. Why PDF & Canvas Zoom In/Out Is Missing (`src/app/layout.tsx`, `src/components/editor/NoteEditorClient.tsx`, `src/lib/data/pdfImport.ts`, `src/components/editor/PageCanvas.tsx`)

1. **No zoom state or transform pipeline**: `NoteEditorClient` renders `PageCanvas` at fixed `w-full max-w-[816px]` inside `<main className="overflow-y-auto">` with zero `zoomScale` state, zero pinch-to-zoom handler, zero zoom toolbar, and zero Zoom View (`S16`).
2. **Viewport locks scaling (`src/app/layout.tsx:16-23`)**: `maximumScale: 1, userScalable: false` disables native browser pinch zoom (rightly preventing full-UI zoom, but requiring an app-level canvas zoom).
3. **1x fixed-DPI PDF rendering & redundant parsing (`src/lib/data/pdfImport.ts:58-76`, `PageCanvas.tsx:149-160`)**:
   - `renderPdfPageToCanvas` re-fetches the raw PDF blob from IndexedDB and calls `pdfjs.getDocument({ data: buf })` **separately for every single page**, rendering at fixed `1x` `page.width` regardless of `devicePixelRatio` or zoom level (resulting in blurry PDFs when scaled up).
   - No `IntersectionObserver` virtualization or canvas memory budget exists for large multi-page PDFs at `2x–4x` zoom.

### 3. Additional Foundation Gaps Found During Audit

- **Export omits PDF backgrounds, media, and tape (`src/lib/data/export.ts:19-111`)**: `renderPageToOffscreenCanvas` skips `page.pdfAssetKey`, `mediaObjects`, and `tapeMasks`.
- **Partial eraser & lasso lack Undo (`PageCanvas.tsx:560-585`, `NoteEditorClient.tsx:216-314`)**: `eraseAt` filters points (leaving a straight connecting line across the erased gap instead of splitting the stroke) and does not register Undo/Redo.
- **Paper template modal targets page 1 only (`NoteEditorClient.tsx:781-796`)**: `PaperTemplateModal` always edits `bundles[0]` instead of the currently active/visible page.
- **Unused schema capabilities**: `Stroke.style` (`dashed | dotted`), `Note.isFavorite`, `templates` store, and `compute_bbox` in Rust exist in schema/types/crate but are unwired in UI.

---

## Schema (`replica/schema.sql` & IndexedDB `DB_VERSION = 2`)

Tables / IndexedDB Stores: **13** (12 existing in `folionote_local_v1` + `pdf_outlines`).
Access rules: Local-first single-device ownership; locked folders (`is_locked = true`) gate note/page reads and global search behind an unlocked session `Set<string>` verified via PBKDF2 (`verifyFolderPasscode`).

See [schema.sql](file:///c:/Users/messi/.gemini/antigravity/scratch/notability-clone/replica/schema.sql) for the full SQL DDL.

**IndexedDB Migration (`DB_VERSION = 1 -> 2` in `src/lib/data/db.ts`)**:
1. Create `pdf_outlines` object store (`keyPath: "id"`, index `"by-note"` on `noteId`) to cache `pdfjs-dist` `doc.getOutline()` trees once per PDF import.
2. Add backward-compatible defaults on read/put for:
   - `notes.lastZoomScale` (default `1.0`).
   - `app_settings`: `pinchZoomEnabled: true`, `oneFingerScrollWithStylus: true`, `autoDeselectEraser: false`, `rulerUnits: "metric"`.
3. Populate default presets in the existing `templates` store so custom paper templates can be saved and reused.

---

## Rust/WASM (`crates/ink-engine/src/lib.rs`) & Data-Layer Architecture

### Rust/WASM Additions (`crates/ink-engine`)

Keep the zero-dependency `cdylib` + `rlib` crate compiled to `public/wasm/ink_engine.wasm` (`npm run build:wasm`) and add:

| exported fn | input | output | purpose |
| --- | --- | --- | --- |
| `smooth_stroke_styled` | `in_ptr, count, base_width, tool_mode, style_mode (0=solid,1=dashed,2=dotted), out_ptr, max_pairs` | ribbon pair count (or segment masks) | Catmull-Rom + pressure/calligraphy + dashed/dotted stroke geometry |
| `decimate_stroke` | `in_ptr, count, epsilon, out_ptr` | decimated point count | Ramer-Douglas-Peucker simplification on `pointerup` so 240Hz stylus strokes store compactly in IndexedDB |
| `split_stroke_at_eraser` | `in_ptr, count, px, py, radius, out_ptr, slice_meta_ptr` | sub-stroke count + `[start, len]` pairs | Cleanly splits a stroke into separate sub-strokes around the eraser circle instead of bridging across the gap |
| `detect_and_snap_shape` | `in_ptr, count, out_ptr` | shape type (`0=none, 1=line, 2=rect, 3=ellipse, 4=triangle`) + snapped points | Hold-at-end shape recognition and geometric snapping |
| `snap_to_ruler` | `px, py, rx, ry, angle_rad, max_dist, out_xy` | `1` if snapped, `0` otherwise | Projects stylus points cleanly along the active Ruler edge |
| `search_text_index` | `query_utf8, corpus_utf8, offsets` | ranked match indices | Fast in-memory substring/relevance search across `ocr_index` + `text_boxes` |

### Stylus & Touch Pipeline Design (`PageCanvas.tsx` + `NoteEditorClient.tsx`)

```
Native DOM Listeners ({ passive: false }) on Page/Viewport Wrapper
 ├── touchType === "stylus" OR PointerEvent.pointerType === "pen"
 │    ├── Native touchstart/touchmove: e.preventDefault() (blocks WebKit Scribble & scroll bounce)
 │    ├── Dedicated Pen State Machine: `penActivePointerIdRef` (never overwritten by touch)
 │    ├── Synchronous coordinate capture (cached rect during stroke, fallback [nativeEvt])
 │    ├── rAF-scheduled `redrawActiveLayer()` (batches 120-240Hz points at display refresh)
 │    └── Synchronous draw-to-inkCanvas on `pointerup` + async IndexedDB `saveStroke`
 │
 └── Direct Finger/Palm Touches (`touchType !== "stylus"`)
      ├── 1 finger while `palmRejectionOn` (`!fingerDrawingEnabled` or pen detected):
      │    └── Ignored for ink; if `oneFingerScrollWithStylus`, passes through to `<main>` scroll!
      ├── 2 fingers moving (pinch): cancels any pending touch stroke -> 60fps zoom transform
      └── 2/3/4-finger quick tap (<300ms, <16px move): Undo / Redo / Focus Mode
```

- **Overlay Isolation**: `TextBox`, `MediaObject`, and `TapeMask` layers apply `pointer-events-none` whenever `activeTool` is `pen | calligraphy | pencil | highlighter | eraser | lasso | laser`, so stylus strokes always reach `activeCanvasRef` uninterrupted.
- **Capacitor iOS (`ios/App/App/`)**: Configure `WKWebView` scroll/Scribble behavior (`UIScribbleInteraction` disabled on canvas or `allowsLinkPreview = false`) so sideloaded/TestFlight iPad builds never hijack Pencil strokes.

### PDF Zoom & Virtualization Pipeline (`pdfImport.ts` + `NoteEditorClient.tsx` + `PageCanvas.tsx`)

| operation | does | caller | input | output | flow |
| --- | --- | --- | --- | --- | --- |
| `getCachedPdfDoc(assetKey)` | Load & cache `PDFDocumentProxy` once per PDF asset | `PageCanvas` / `export.ts` | `pdfAssetKey` | `PDFDocumentProxy` | F03, F07 |
| `renderPdfPageToCanvas(doc, pageNum, canvas, cssWidth, renderScale)` | Render PDF page at `min(dpr * zoomScale, 3.0)` | `PageCanvas` | `doc, pageNum, renderScale` | `void` (DPR canvas) | F03 |
| `extractPdfOutline(doc, noteId, assetKey)` | Read `doc.getOutline()` & resolve page numbers into `pdf_outlines` | `importPdfToNote` | `PDFDocumentProxy` | `PdfOutlineNode[]` | F05 |
| `ZoomController` (Pinch + Pill + Zoom View) | Manage `zoomScale` (`0.5–4.0`), focal-point scroll offset, and `S16` magnified pane | `NoteEditorClient` | pinch / `+`/`-`/`Fit` | `zoomScale, pan` | F03 |
| `exportNote()` (Fixed) | Composite PDF page + paper + ink + media + tape masks | `S13` | `noteId, format, opts` | `Blob` | F07 |

---

## The Parts That Bite

- **Passive vs. non-passive React touch listeners**: JSX `onTouchStart` cannot call `e.preventDefault()` reliably in WebKit/Chrome. All Scribble/pinch/scroll-lock touch listeners must be registered via `useEffect` with `el.addEventListener("touchstart", fn, { passive: false })` and `el.addEventListener("touchmove", fn, { passive: false })`.
- **iOS WebKit canvas memory ceiling**: A 100-page PDF rendered at `3x` zoom (`~2500×3200px` per canvas = ~32MB RGBA each) will crash `WKWebView` (~256–384MB limit). Virtualize with `IntersectionObserver` so only the visible page ±1 renders high-DPR PDF + ink canvases, releasing offscreen `pdfCanvas` dimensions (`width = 0; height = 0`) when out of range.
- **Coordinate precision across zoom**: Store all `Stroke.points`, `TextBox`, `MediaObject`, and `TapeMask` coordinates in **unscaled page space** (`0..page.width`, `0..page.height`), converting pointer events with `(clientX - rect.left) * (page.width / rect.width)` so zoomed strokes stay aligned across zoom changes and exports.
- **`1-finger scroll` vs `touch-action: none`**: When `applePencilOnly` (`stylusOnly`) is active, set `touch-action: pan-x pan-y` on the canvas (not `touch-none`), and use non-passive `touchstart` `preventDefault()` **only** when `touchType === "stylus"`—this lets WebKit natively scroll with 1 finger while drawing crisply with the stylus!
- **Audio-to-ink timestamp sync**: Keep the `performance.now() - recordingStartPerfMs` anchor from `MediaRecorder.onstart` (`AudioBar.tsx:103`).

---

## Build Order (Implementation Plan)

### Milestone 1: Fix Stylus Reliability & Palm Rejection (Unblock Core Writing — `S04`, `S15`)
- **Files**: `src/components/editor/PageCanvas.tsx`, `src/components/editor/NoteEditorClient.tsx`, `src/app/settings/page.tsx`, `src/lib/data/db.ts`, `src/lib/data/types.ts`, `ios/App/App/`
- **Changes**:
  1. Replace passive React touch handlers with native `{ passive: false }` listeners that isolate `touchType === "stylus"` and `pointerType === "pen"`.
  2. Separate pen pointer state from multi-touch gesture state; eliminate `async` blocking inside `pointerdown`/`pointermove`; cache `rect` per stroke; batch `redrawActiveLayer()` in `requestAnimationFrame`; draw finished stroke onto `inkCanvasRef` synchronously on `pointerup`.
  3. Wire `settings.fingerDrawingEnabled` + `oneFingerScrollWithStylus` from IndexedDB (`db.ts`) into `NoteEditorClient`; toggle `touch-action` between `pan-x pan-y` (stylus-only scroll mode) and `none` (finger drawing mode), and set overlays (`TextBox`, `MediaObject`, `TapeMask`) to `pointer-events-none` during drawing tools.
  4. Add E2E tests in `e2e/flows.spec.ts` covering `pointercancel` resilience, overlay pass-through while drawing, and 1-finger scroll + stylus write.

### Milestone 2: PDF & Canvas Zoom + Crisp Virtualized PDF Pipeline (`S04`, `S09`, `S13`, `S16`)
- **Files**: `src/lib/data/pdfImport.ts`, `src/components/editor/NoteEditorClient.tsx`, `src/components/editor/PageCanvas.tsx`, `src/components/editor/ZoomControls.tsx` (new), `src/components/editor/ZoomViewPane.tsx` (new), `src/lib/data/export.ts`, `src/lib/data/db.ts`
- **Changes**:
  1. Add `PDFDocumentProxy` memory cache (`getCachedPdfDoc`) and `IntersectionObserver` page virtualization + debounced DPR zoom re-rendering (`min(dpr * zoomScale, 3.0)`).
  2. Add pinch-to-zoom (`0.5x–4.0x`) with focal-point preservation, floating zoom pill (`-`, `%`, `+`, `Fit Width`), and persist `notes.lastZoomScale` in IndexedDB (`DB_VERSION = 2`).
  3. Build **Zoom View (`S16`)**: draggable target box on canvas + magnified bottom writing pane with auto-advance.
  4. Fix `export.ts` (`renderPageToOffscreenCanvas`) to render PDF backgrounds, `mediaObjects`, and `tapeMasks`.

### Milestone 3: Rust/WASM Geometry & Partial Erase / Undo Upgrades (`crates/ink-engine`, `S04`, `S05`, `S08`)
- **Files**: `crates/ink-engine/src/lib.rs`, `src/lib/wasm/inkEngine.ts`, `src/components/editor/PageCanvas.tsx`, `src/components/editor/ToolboxBar.tsx`, `src/components/editor/NoteEditorClient.tsx`
- **Changes**:
  1. Implement `decimate_stroke`, `split_stroke_at_eraser`, `smooth_stroke_styled` (dashed/dotted), `detect_and_snap_shape`, and `snap_to_ruler` in Rust with `cargo test` unit coverage (`npm run test:rust` + `npm run build:wasm`).
  2. Wire Undo/Redo (`onRegisterUndo`) for `eraseAt`, Lasso move/resize/recolor/delete/duplicate, and TextBox/Media edits.
  3. Add **Auto-Deselect Eraser** setting & restore, **Dashed/Dotted** line style in `ToolboxBar`, **Hold-to-Snap Shapes**, and **Ruler** overlay.

### Milestone 4: Remaining Notability Must/Should Parity (`S01`, `S06`, `S07`, `S09`, `S10`, `S11`, `S12`)
- **Files**: `src/app/page.tsx`, `src/components/editor/EditorModals.tsx`, `src/components/editor/AudioBar.tsx`, `src/lib/ocr/handwritingOcr.ts`, `src/lib/data/db.ts`
- **Changes**:
  1. Extract & store PDF Outlines (`pdf_outlines`) on import and add `Pages | Bookmarks | Outline` tabs + content search in `PageManagerModal` (`S09`).
  2. Fix `PaperTemplateModal` (`S10`) to target the currently visible page (or all pages) and wire saved `templates` + cover picker.
  3. Add **Favorites** smart view & star toggle in Library (`S01`), **4-finger Focus Mode** gesture, **Audio clip rename/split**, **Background handwriting OCR worker**, **Web Clip** card rendering, and **Presentation Mode** clean view.
