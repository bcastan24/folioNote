# Recon map: Notability (iOS / iPadOS)

Scope: Core note-taking loop (Library, Canvas/PDF annotation, Zoom & Stylus UX, Audio-sync recording, Search & Export)
For: Personal or internal use (FolioNote local-first mobile rebuild)
Date: 2026-12-17

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | Help Center (Ginger Labs) | https://support.gingerlabs.com/ | Library, folders, toolbox, Zoom View & pinch-to-zoom, palm rejection & 1-finger scroll, ruler, shapes, audio replay/edit, PDF outlines, search/OCR, page manager, locked folders, recently deleted |
| 2 | Pricing & Plans | https://notability.com/pricing | Starter (free, 5 notes), Lite, Plus, Pro, Classic (one-time), Business, Education |
| 3 | App Store Listing | https://apps.apple.com/app/id360593530 | iOS/iPadOS positioning, Apple Pencil ink, PDF markup, audio sync, multi-note, presentation mode |
| 4 | Marketing Site | https://notability.com/ | Core loop positioning, feature overview, handwriting & math conversion |
| 5 | Release Notes (v15.x–16.13+) | https://support.gingerlabs.com/ | Calligraphy pen, 48 custom colors, narrow margins, focus mode (4-finger tap), tape sizes, nested folders, shapes & connectors, ruler |

## Core loop

Organize notes in folders, capture handwritten/typed notes and zoomed PDF annotations with reliable stylus + palm rejection alongside time-synced audio recordings, then replay, search, and export them.

## Screens

| ID | screen | route / how to reach | purpose | key components | states seen |
| --- | --- | --- | --- | --- | --- |
| S01 | Library (Home) | App launch root view | Browse, sort, search, and organize all notes and folders | Left sidebar (folders, All Notes, Favorites, Unfiled, Recently Deleted), note list/grid with favorite star, search bar, sort/view toggle, New Note CTA, Import CTA, Settings gear | empty, loading, filled (list/grid), sync error, compact/mobile |
| S02 | Folder Management Sheet | Sidebar `+` or long-press folder in S01 | Create, rename, color-code, nest, lock, or delete folders | Text input, color swatch picker, parent folder selector, lock toggle, delete action | empty, filled, error (duplicate name) |
| S03 | Locked Folder Unlock | Tap locked folder in S01 | Gate access to private folders | Biometric prompt (Face ID / Touch ID), passcode keypad, cancel | default, error (wrong passcode), permission denied |
| S04 | Note Editor (Canvas) | Tap note in S01 or New Note CTA | Write, type, sketch, zoom/pan PDFs, and record audio | Infinite vertical zoomable page canvas, zoom indicator/controls (`-`, `%`, `+`, Fit), top nav (Back, Undo/Redo, Title, Palm Rejection, Audio, Share, Page Manager, More), movable Toolbox, optional Ruler overlay | empty, loading, filled, zoomed (pinch/toolbar), focus mode (4-finger tap), read-only/presentation mode, error |
| S05 | Toolbox Style & Preset Tray | Tap active tool in S04 Toolbox | Configure stroke width, line style (solid/dashed/dotted), ink presets, colors, eraser mode, or tape size | Stroke width slider/presets, style selector (solid/dashed/dotted), 48 custom color swatches, partial/whole eraser toggle + auto-deselect, tape size presets | filled, editing presets |
| S06 | Audio Recording & Replay Bar | Tap Mic or Play in S04 top bar | Record audio synced to ink/text, edit clips, and replay with timestamp jump | Record/Stop button, input level meter, timer, recording switcher, Play/Pause, scrubber, ±10s skip, speed (0.7x–2.0x), clip rename/split/trim | idle, recording, paused, playing (ink highlights), permission denied, error |
| S07 | Media & Insert Menu | Tap `+` in S04 Toolbox or Import in S01 | Insert photos, camera scans, stickers, sticky notes, web clips, or PDFs | Action menu (Photo Library, Camera, Scan Document with edge crop, Stickers/GIFs, Sticky Note, Web Clip, Import File), PDF import margin options | default, scanning, importing, permission denied |
| S08 | Lasso Selection & Convert Menu | Circle ink with Lasso in S04 and tap selection | Manipulate or convert selected ink | Selection bounding box with corner resize handles, popover (Style/Recolor, Duplicate, Cut/Copy, Convert to Text/Math, Group, Delete) | selected, converting, error |
| S09 | Content / Page Manager | Tap Page Manager icon in S04 upper-right | Navigate pages/PDF outlines, filter bookmarks, search within note, and bulk-manage pages | Tab switcher (Pages / Bookmarks / PDF Outline TOC), expandable thumbnail grid, In-Note Search bar, reorder/duplicate/move/delete/rotate page actions | single page, multi-page, bookmarked filter, PDF outline tree, search-filtered, empty |
| S10 | Paper & Template Picker | S04 `...` > Paper/Templates or New Note setup | Customize page background, color, margins, orientation, and note cover | Pattern grid (blank, ruled, grid, dot), paper color picker, margin toggle (standard/narrow), scope toggle (current page / all pages), cover picker | loading, filled, custom saved |
| S11 | Multi-Note Switcher (Split View) | Swipe from left edge or Split button in S04 | Open and edit two notes side-by-side or top-bottom | Recent/library note drawer, side-by-side / stacked pane, swap notes, independent scroll/zoom | closed, open, split active |
| S12 | Global Search & Filter | Tap Search bar in S01 | Search titles, typed text, handwritten OCR, PDF text, and image text | Search input, folder filter chips, grouped results list with match snippets and page jump | empty query, indexing, results, no results |
| S13 | Export & Share Sheet | Tap Share icon in S04 or bulk-select in S01 | Export notes (including PDF backgrounds & annotations) in portable formats | Format picker (PDF, Image, RTF, `.folionote`), include paper/audio toggles, page range, native/browser share | configuring, exporting, error |
| S14 | Recently Deleted (Trash) | Tap Recently Deleted in S01 sidebar | Recover or permanently purge deleted notes (30-day retention) | Deleted notes list with days-remaining badge, Recover button, Empty Trash / Delete Permanently | empty, filled, confirm delete |
| S15 | Settings & Connectors | Tap Settings gear in S01 | Configure defaults, stylus/palm gestures, zoom behavior, OCR, and backups | Default paper/margin, Pinch-to-Zoom toggle, Stylus-only & 1-finger scroll toggles, Auto-deselect eraser toggle, Ruler units, OCR language, local archive backup / cloud connectors | default, disconnected, sync error / quota full |
| S16 | Zoom View (Precision Box) | Tap Zoom icon in S04 Toolbox | Write fine handwriting inside a magnified bottom pane with auto-advance | Target box on page (draggable/resizable), magnified writing canvas at bottom, auto-scroll/next-line advance button, close button | closed, active, auto-advancing |

## Flows

```
F01 Create a note, handwrite with stylus + palm rejection, and save
    S01 (New Note) -> S04 (Canvas, stylus detected / palm rejected) -> S05 (Pick Pen/Color) -> S04 (Write ink)
    happy path clicks: 3
    edge: Resting palm touches before/during stylus stroke, OS Scribble/gesture interception, rapid 240Hz dots/crosses, passive capacitive stylus fallback, accidental stroke (2-finger Undo / 3-finger Redo)
```

```
F02 Record audio and replay synced to ink
    S04 -> S06 (Tap Mic, record while writing) -> S06 (Stop, tap Play) -> S04 (Hand tool: tap ink to jump audio)
    happy path clicks: 3
    edge: Microphone permission denied, multiple recordings in one note, background audio interruption, clip split/trim
```

```
F03 Import or scan a PDF, zoom/pan, and annotate with margins
    S01/S04 -> S07 (Import PDF / Scan Document) -> S04 (PDF rendered as pages) -> S04/S16 (Pinch-to-zoom / toolbar zoom / Zoom View) -> S05 (Highlighter/Pen) -> S04
    happy path clicks: 4
    edge: Password-protected PDF, very large multi-hundred-page PDF (memory/DPR canvas limits at 3x-4x zoom), PDF with internal outline/TOC, exporting annotated PDF with background preserved
```

```
F04 Lasso handwriting and convert to text or math
    S04 (Select Lasso) -> S04 (Circle strokes) -> S08 (Tap selection -> Move/Resize/Recolor/Convert -> Text/Math) -> S04
    happy path clicks: 4
    edge: Unrecognized handwriting, mixed text and drawing in selection, wrong recognition language
```

```
F05 Manage pages, PDF outlines, and compare two notes side-by-side
    S04 -> S09 (Pages / Bookmarks / PDF Outline TOC -> Reorder/duplicate/delete/jump) -> S04 -> S11 (Split View)
    happy path clicks: 4
    edge: Compact mobile width (stacked split view), jumping via PDF outline headings, changing paper template on page > 1
```

```
F06 Search handwritten and PDF notes
    S01 -> S12 (Type query, filter by folder) -> S04 (Jumps to matched page)
    happy path clicks: 3
    edge: Handwriting OCR still indexing new notes, zero matches, searching inside a locked folder
```

```
F07 Export note or run backup
    S04 -> S13 (Select PDF/PNG/RTF/.folionote + options -> Export)
    S01 -> S15 (Backup -> Local Archive / Cloud provider)
    happy path clicks: 3
    edge: Exporting multi-page PDF with underlying PDF background + ink + media + tape masks, large audio+PDF bundle
```

## Components

| component | variants | states | used on |
| --- | --- | --- | --- |
| Button | primary, secondary, icon, danger | default, pressed, disabled, loading | all |
| Floating / Docked Toolbox | docked top, floating pill, focus-mode minimal | expanded, collapsed, dragging | S04, S11 |
| Tool Style & Color Tray | stroke width, line style (solid/dashed/dotted), color grid (48 custom), eraser mode + auto-deselect, tape size | open, editing custom color, closed | S05 |
| Zoom Control Pill & Zoom View Box | compact zoom pill (`-` / `%` / `+` / Fit), bottom magnified Zoom View pane | 50%–400%, auto-advance active, hidden | S04, S16 |
| Ruler Overlay | straightedge with tick marks + angle readout | hidden, active, dragging, rotating | S04 |
| Note Card / Row | grid card (cover/thumbnail + title + star + date), list row | default, favorited, selected, locked | S01, S12, S14 |
| Sidebar Folder Tree | folder (nested), smart view (All, Favorites, Unfiled, Trash) | expanded, collapsed, locked, active | S01 |
| Audio Scrubber & Meter | recording bar, playback bar | idle, recording, playing, paused | S06 |
| Page Thumbnail Tile & Outline Row | single, multi-select, bookmarked, outline heading | default, selected, bookmarked | S09, S11 |
| Search Input & Filter Bar | global library, in-note | empty, typing, filtered | S01, S09, S12 |
| Popover / Action Sheet | context menu, export options, template picker | open, closed | S02, S07, S08, S10, S13 |
| Toast / Banner | sync status, error, undo confirmation | visible, dismissed | S01, S04, S15 |

## Inferred data model

```
Folder        id, parent_id, name, color_hex, is_locked, lock_salt, lock_hash, sort_order, created_at, updated_at
              evidence: S01 sidebar, S02 folder sheet, S03 locked folders, help article "Folders/Subjects"
              confidence: high

Note          id, folder_id, title, cover_id, default_template_id, is_favorite, last_zoom_scale, deleted_at, created_at, updated_at
              evidence: S01 list/grid, S04 persistent zoom per note, S10 covers/templates, S14 Recently Deleted (30-day retention)
              confidence: high

Page          id, note_id, page_index, template_id, pattern, paper_color_hex, pdf_asset_key, pdf_page_number, width, height, margin_mode, rotation, is_bookmarked, created_at, updated_at
              evidence: S04 canvas, S07 PDF import with margins, S09 Page Manager reorder/rotate/bookmark
              confidence: high

PdfOutline    id, pdf_asset_key, note_id, outline_json, created_at
              evidence: S09 PDF Outline / Table of Contents navigation
              confidence: high

Stroke        id, page_id, tool_type (pen|calligraphy|pencil|highlighter), color_hex, width, style (solid|dashed|dotted), points_blob, bbox, audio_recording_id, audio_timestamp_ms
              evidence: S04 ink canvas, S05 tool presets & dashed/dotted lines, S06 Note Replay tap-to-jump
              confidence: high

TextBox       id, page_id, x, y, width, height, plain_text, font_size, color_hex, bold, italic, audio_recording_id, audio_timestamp_ms
              evidence: S04 text tool, S06 synced text highlight during playback
              confidence: high

MediaObject   id, page_id, type (image|scan|sticker|sticky_note|web_clip|math_svg), x, y, width, height, asset_key, data_url, metadata_json, audio_recording_id, audio_timestamp_ms
              evidence: S07 insert menu (Web Clip, Scan, Photo), S08 math conversion
              confidence: high

TapeMask      id, page_id, x, y, width, height, color_hex, is_revealed
              evidence: S04/S05 Tape tool for self-quizzing
              confidence: high

AudioRecording id, note_id, title, audio_blob_key, mime_type, duration_ms, created_at
              evidence: S06 recording switcher, playback speed, time-stamped audio
              confidence: high

Template      id, name, pattern (blank|ruled|grid|dot), paper_color_hex, line_spacing, orientation, is_custom
              evidence: S10 paper & template picker, Settings > Document Defaults
              confidence: high

OCRIndex      id, note_id, page_id, extracted_text, language, indexed_at
              evidence: S12 global search, S09 in-note search, help article "Handwriting Search"
              confidence: high

AppSettings   id, default_pattern, default_paper_color_hex, default_margin_mode, focus_gesture_enabled, finger_drawing_enabled, pinch_zoom_enabled, one_finger_scroll_with_stylus, auto_deselect_eraser, ruler_units, ocr_language, backup_provider
              evidence: S15 Settings (zoom toggle, palm rejection / 1-finger scroll, auto-deselect eraser, ruler units)
              confidence: high
```

Relationships: `Folder 1-n Folder` (nested), `Folder 1-n Note`, `Note 1-n Page`, `Note 1-n AudioRecording`, `Note 1-n PdfOutline`, `Page 1-n Stroke`, `Page 1-n TextBox`, `Page 1-n MediaObject`, `Page 1-n TapeMask`, `Note 1-n OCRIndex`.

## Feature matrix

See `features.csv`. Must: 20, should: 19, could: 5, skip: 4.

## Out of scope (cannot or should not be cloned)

- **Notability Gallery (20,000+ community templates):** User-generated/licensed content marketplace owned by Ginger Labs.
- **Notability Cloud real-time collaboration:** Proprietary multi-platform backend with live cursors; out of scope for personal/local-first core loop.
- **AI Study Suite (Smart Notes, Chat with Notes, YouTube-to-Note, AI Quizzes/Flashcards, Live Cloud Transcripts):** Server-side LLM/ASR product layer outside the core note-taking loop.
- **Notability Business / Education MDM:** Enterprise admin console and Apple School Manager licensing.

## Size

Screens 16, flows 7, entities 12. Hard parts: reliable WebKit/Capacitor stylus pointer capture with non-passive Scribble/gesture suppression and 1-finger scroll palm rejection, DPR-aware multi-page PDF zooming & virtualization without exceeding mobile canvas memory, low-latency Rust/WASM vector ink + shape snapping + clean stroke-splitting partial erase, audio-to-stroke timestamp synchronization, and on-device handwriting OCR indexing. Size: M (upgrade phase on top of existing Next.js + Rust/WASM + IndexedDB foundation).
