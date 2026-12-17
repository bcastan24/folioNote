# Parity Report: FolioNote vs. Notability (iOS / iPadOS)

Date: 2026-12-16
Verdict: **Not shippable yet** (4 must-have items are `no` or `partial`; 14 of 18 must-haves complete)

## Overall Scores

- **Feature Parity**: **83.8 / 100** (33 counted features; 4 out-of-scope features skipped)
- **Must-Haves**: **14 / 18** done
- **Layout Diff (`imgdiff.py`)**: Not run — no reference screenshots exist in `replica/screens/` to compare against.

## Area Breakdown (Weakest First)

| area | score | features |
| --- | --- | --- |
| sync | 0.0 | 2 |
| conversion | 50.0 | 2 |
| backup | 50.0 | 1 |
| pdf | 75.0 | 2 |
| editor | 78.6 | 3 |
| search | 80.0 | 2 |
| templates | 83.3 | 2 |
| ink | 89.3 | 5 |
| library, audio, pages, export, study, multitasking, media, security, presentation | 100.0 | 14 |

## Missing & Partial Features (in Build Order)

1. **[must] sync**: `iCloud sync across Apple devices` — `no` (local-first IndexedDB chosen instead of cloud sync)
2. **[must] editor**: `Typed Text boxes with rich formatting` — `partial` (inline text boxes work; rich formatting toolbar for bold/italic/size/list not yet wired)
3. **[must] ink**: `Lasso selection tool to move resize recolor and duplicate ink` — `partial` (drag-move, recolor popover, duplicate-with-retained-selection, delete, and convert work; resize handle pending)
4. **[must] pdf**: `In-app Document Scanner to capture physical pages as PDFs` — `partial` (camera capture inserts image onto page; no edge-crop-to-PDF pipeline)
5. **[should] backup**: `One-way Auto-Backup to Google Drive Dropbox OneDrive Box or WebDAV` — `partial` (manual `.folionote` archive download in Settings)
6. **[should] conversion**: `Convert lassoed handwriting to typed text` — `partial` (placeholder conversion creates text box; needs real OCR recognizer)
7. **[should] conversion**: `Convert lassoed handwritten equations to math objects` — `partial` (placeholder conversion creates math object; needs math recognizer)
8. **[should] search**: `On-device handwriting OCR indexing and search` — `partial` (PDF text and typed text indexed; ink stroke OCR not yet wired)
9. **[could] sync**: `Version history restore for individual notes` — `no`
10. **[could] templates**: `Custom note covers and default paper template settings` — `partial` (default template settings implemented; cover picker UI pending)

## Behaviour Diff (by Recon Flow)

| flow | original (Notability) | clone (FolioNote) | fix or keep |
| --- | --- | --- | --- |
| F01 Create, handwrite & save | Native PencilKit ink + auto-syncs to iCloud | Rust/WASM Catmull-Rom ink + instant IndexedDB save, 2-finger Undo / 3-finger Redo | **Keep** (faster load; add iCloud/CloudKit only if multi-device sync is wanted later) |
| F02 Audio record & replay | Records AAC + replays with dimmed ink & Hand-mode tap-to-jump | Records WebM via `MediaRecorder` + replays with dimmed ink & tap-to-jump; requires HTTPS on iPad Safari for mic | **Keep** (works well; Capacitor/Xcode build will remove HTTPS requirement) |
| F03 Import / scan PDF | Native `PDFKit` + document edge-detection scanner | `pdfjs-dist` multi-page import + text indexing; camera capture inserts raw photo without perspective crop | **Fix** (add perspective crop-to-PDF if scanning physical pages is needed) |
| F04 Lasso & convert | Move, resize/rotate handles, recolor, duplicate, real handwriting/math conversion | Drag-move, recolor popover (auto-clears), duplicate (keeps selection on duplicate), stub text/math conversion; no resize handle | **Fix** (add corner resize handle on selection box + real OCR/math recognition) |
| F05 Page manager & split view | Drag thumbnails between two split notes, reorder/rotate/bookmark | Reorder/duplicate/rotate/bookmark/delete in Page Manager + side-by-side/stacked Split View (read-only second pane) | **Keep** (or make second split pane editable later) |
| F06 Search | Global + in-note search across titles, typed text, PDF text, and handwriting OCR | Global + in-note search across titles, typed text, and PDF text (skips locked folders); no handwriting stroke OCR | **Fix** (wire client-side OCR worker for handwritten strokes) |
| F07 Export & auto-backup | Export PDF/PNG/RTF/`.note` + background auto-backup to Drive/Dropbox/OneDrive | Export PDF/PNG/RTF/`.folionote` zip + manual archive download in Settings | **Keep** (for local-first) or add OAuth connectors later |

## Top 5 Things to Build Next

1. **Lasso corner resize handle** (`S08` must-have) — drag corner handles on the unified selection box to scale selected strokes.
2. **Rich text formatting toolbar** (`S04` must-have) — floating bold/italic/font-size/color controls when editing a `TextBox`.
3. **Handwriting stroke OCR** (`S08` / `S12` should-have) — run client-side OCR (e.g., `tesseract.js` on rendered ink canvas) for both `Convert to Text` and `ocr_index` search.
4. **Document scanner edge-crop to PDF** (`S07` must-have) — allow cropping a camera capture into a clean PDF page.
5. **Capacitor iPadOS wrapper** — wrap the Next.js + Rust/WASM build in Capacitor for Xcode so it runs 100% standalone on your iPad without your Windows PC.
