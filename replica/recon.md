# Recon map: Notability (iOS / iPadOS)

Scope: Core note-taking loop (Library, Canvas/PDF annotation, Audio-sync recording, Search & Export)
For: Personal or internal use
Date: 2026-12-15

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | Help Center (Ginger Labs) | https://support.gingerlabs.com/ | Library, folders, toolbox, audio replay, search/OCR, page manager, auto-backup, locked folders, recently deleted |
| 2 | Pricing & Plans | https://notability.com/pricing | Starter (free, 5 notes), Lite, Plus, Pro, Classic (one-time), Business, Education |
| 3 | App Store Listing | https://apps.apple.com/app/id360593530 | iOS/iPadOS positioning, Apple Pencil ink, PDF markup, audio sync, multi-note |
| 4 | Marketing Site | https://notability.com/ | Core loop positioning, feature overview, handwriting & math conversion |
| 5 | Release Notes (v15.x–16.13+) | https://support.gingerlabs.com/ | Calligraphy pen, 48 custom colors, narrow margins, focus mode (4-finger tap), tape sizes, nested folders |

## Core loop

Organize notes in folders, capture handwritten/typed notes and PDF annotations alongside time-synced audio recordings, then replay, search, and export them.

## Screens

| ID | screen | route / how to reach | purpose | key components | states seen |
| --- | --- | --- | --- | --- | --- |
| S01 | Library (Home) | App launch root view | Browse, sort, search, and organize all notes and folders | Left sidebar (folders, All Notes, Unfiled, Recently Deleted), note list/grid, search bar, sort/view toggle, New Note CTA, Import CTA, Settings gear | empty, loading, filled (list/grid), sync error, compact/mobile |
| S02 | Folder Management Sheet | Sidebar `+` or long-press folder in S01 | Create, rename, color-code, nest, lock, or delete folders | Text input, color swatch picker, parent folder selector, lock toggle, delete action | empty, filled, error (duplicate name) |
| S03 | Locked Folder Unlock | Tap locked folder in S01 | Gate access to private folders | Biometric prompt (Face ID / Touch ID), passcode keypad, cancel | default, error (wrong passcode), permission denied |
| S04 | Note Editor (Canvas) | Tap note in S01 or New Note CTA | Write, type, sketch, annotate PDFs, and record audio | Infinite vertical page canvas, top nav (Back, Undo/Redo, Title, Audio, Share, Page Manager, More), movable floating/docked Toolbox | empty, loading, filled, focus mode (4-finger tap), read-only/hand mode, error |
| S05 | Toolbox Style & Preset Tray | Tap active tool in S04 Toolbox | Configure stroke width, ink style, colors, eraser mode, or tape size | Stroke width slider/presets, style selector, 48 custom color swatches, partial/whole eraser toggle, tape size presets | filled, editing presets |
| S06 | Audio Recording & Replay Bar | Tap Mic or Play in S04 top bar | Record audio synced to ink/text and replay with timestamp jump | Record/Stop button, input level meter, timer, recording switcher, Play/Pause, scrubber, ±10s skip, speed (0.7x–2.0x) | idle, recording, paused, playing (ink highlights), permission denied, error |
| S07 | Media & Insert Menu | Tap `+` in S04 Toolbox or Import in S01 | Insert photos, camera scans, stickers, sticky notes, or external files | Action menu (Photo Library, Camera, Scan Document, Stickers/GIFs, Sticky Note, Import File), PDF import margin options | default, scanning, importing, permission denied |
| S08 | Lasso Selection & Convert Menu | Circle ink with Lasso in S04 and tap selection | Manipulate or convert selected ink | Selection bounding box, popover (Style, Duplicate, Cut/Copy, Convert to Text/Math/Graph, Group, Delete) | selected, converting, error |
| S09 | Content / Page Manager | Tap Page Manager icon in S04 upper-right | Navigate, search within note, and bulk-manage pages | Expandable thumbnail grid, In-Note Search bar, Select toggle, reorder/duplicate/copy/move/delete/rotate page actions | single page, multi-page, multi-select, search-filtered, empty search |
| S10 | Paper & Template Picker | S04 `...` > Paper/Templates or New Note setup | Customize page background, color, margins, and note cover | Pattern grid (blank, ruled, grid, dot), paper color picker, margin toggle (standard/narrow), orientation, cover picker | loading, filled, custom saved |
| S11 | Multi-Note Switcher (Split View) | Swipe from left edge in S04 | Open and edit two notes side-by-side or top-bottom | Recent/library note drawer, drag-and-drop target (Open on Right / Bottom), swap notes, toggle orientation | closed, open, split active |
| S12 | Global Search & Filter | Tap Search bar in S01 | Search titles, typed text, handwritten OCR, PDF text, and image text | Search input, folder filter chips, grouped results list with match snippets | empty query, indexing, results, no results |
| S13 | Export & Share Sheet | Tap Share icon in S04 or bulk-select in S01 | Export notes in portable formats | Format picker (PDF, Image, RTF, `.note`), include paper/audio toggles, page range, iOS Share Sheet | configuring, exporting, error |
| S14 | Recently Deleted (Trash) | Tap Recently Deleted in S01 sidebar | Recover or permanently purge deleted notes (30-day retention) | Deleted notes list with days-remaining badge, Recover button, Empty Trash / Delete Permanently | empty, filled, confirm delete |
| S15 | Settings & Connectors | Tap Settings gear in S01 | Configure sync, auto-backup, defaults, gestures, OCR, and security | Sync toggle (iCloud), Auto-Backup provider list (Drive, Dropbox, OneDrive, Box, WebDAV), format selector, gesture toggles, passcode settings | default, disconnected, sync error / quota full |

## Flows

```
F01 Create a note, handwrite, and save
    S01 (New Note) -> S04 (Canvas) -> S05 (Pick Pen/Color) -> S04 (Write ink)
    happy path clicks: 3
    edge: Apple Pencil disconnected (finger drawing fallback), iCloud storage full warning, accidental stroke (Undo)
```

```
F02 Record audio and replay synced to ink
    S04 -> S06 (Tap Mic, record while writing) -> S06 (Stop, tap Play) -> S04 (Hand tool: tap ink to jump audio)
    happy path clicks: 3
    edge: Microphone permission denied, multiple recordings in one note, background audio interruption (phone call)
```

```
F03 Import or scan a PDF and annotate with margins
    S01/S04 -> S07 (Import PDF / Scan Document) -> S04 (PDF rendered as pages) -> S05 (Highlighter/Pen) -> S04
    happy path clicks: 4
    edge: Password-protected PDF, very large multi-hundred-page PDF (memory/loading state), camera permission denied on scan
```

```
F04 Lasso handwriting and convert to text or math
    S04 (Select Lasso) -> S04 (Circle strokes) -> S08 (Tap selection -> Convert -> Text/Math) -> S04
    happy path clicks: 4
    edge: Unrecognized handwriting, mixed text and drawing in selection, wrong recognition language
```

```
F05 Manage pages and compare two notes side-by-side
    S04 -> S09 (Reorder/duplicate/delete pages) -> S04 -> S11 (Swipe left edge, Open on Right)
    happy path clicks: 4
    edge: Compact iPhone width (split view unavailable or stacked), dragging pages between two open notes
```

```
F06 Search handwritten and PDF notes
    S01 -> S12 (Type query, filter by folder) -> S04 (Jumps to matched page)
    happy path clicks: 3
    edge: Handwriting OCR still indexing new notes, zero matches, searching inside a locked folder
```

```
F07 Export note or run one-way auto-backup
    S04 -> S13 (Select PDF + options -> Share)
    S01 -> S15 (Connectors -> Auto-Backup -> Google Drive/Dropbox -> PDF)
    happy path clicks: 3
    edge: OAuth token expired for backup provider, offline export/backup queued, large audio+PDF bundle
```

## Components

| component | variants | states | used on |
| --- | --- | --- | --- |
| Button | primary, secondary, icon, danger | default, pressed, disabled, loading | all |
| Floating / Docked Toolbox | docked top, floating pill, focus-mode minimal | expanded, collapsed, dragging | S04, S11 |
| Tool Style & Color Tray | stroke width, color grid (48 custom), eraser mode, tape size | open, editing custom color, closed | S05 |
| Note Card / Row | grid card (thumbnail + title + date), list row | default, selected (bulk mode), syncing, locked | S01, S12, S14 |
| Sidebar Folder Tree | folder (nested), smart view (All, Unfiled, Trash) | expanded, collapsed, locked, active | S01 |
| Audio Scrubber & Meter | recording bar, playback bar | idle, recording, playing, paused | S06 |
| Page Thumbnail Tile | single, multi-select, bookmarked | default, selected, dragging | S09, S11 |
| Search Input & Filter Bar | global library, in-note | empty, typing, filtered | S01, S09, S12 |
| Popover / Action Sheet | context menu, export options, template picker | open, closed | S02, S07, S08, S10, S13 |
| Toast / Banner | sync status, error, undo confirmation | visible, dismissed | S01, S04, S15 |

## Inferred data model

```
Folder        id, parent_id, name, color_hex, is_locked, sort_order, created_at, updated_at
              evidence: S01 sidebar, S02 folder sheet, S03 locked folders, help article "Folders/Subjects"
              confidence: high

Note          id, folder_id, title, cover_id, default_template_id, is_favorite, deleted_at, created_at, updated_at
              evidence: S01 list/grid, S10 covers/templates, S14 Recently Deleted (30-day retention)
              confidence: high

Page          id, note_id, page_index, template_id, pdf_asset_id, pdf_page_number, width, height, margin_mode, rotation, is_bookmarked
              evidence: S04 canvas, S07 PDF import with margins, S09 Page Manager reorder/rotate/bookmark
              confidence: high

Stroke        id, page_id, tool_type (pen|calligraphy|pencil|highlighter), color_hex, width, style, points_blob, bounding_box, audio_recording_id, audio_timestamp_ms
              evidence: S04 ink canvas, S05 tool presets, S06 Note Replay tap-to-jump
              confidence: high

TextBox       id, page_id, x, y, width, height, rich_text_json, audio_recording_id, audio_timestamp_ms
              evidence: S04 text tool, S06 synced text highlight during playback
              confidence: high

MediaObject   id, page_id, type (image|scan|sticker|sticky_note|web_clip|math_svg), x, y, width, height, asset_uri, metadata_json, audio_recording_id, audio_timestamp_ms
              evidence: S07 insert menu, S08 math conversion
              confidence: high

TapeMask      id, page_id, x, y, width, height, color_hex, is_revealed
              evidence: S04/S05 Tape tool for self-quizzing
              confidence: high

AudioRecording id, note_id, title, audio_uri, duration_ms, created_at
              evidence: S06 recording switcher, playback speed, time-stamped audio
              confidence: high

Template      id, name, pattern (blank|ruled|grid|dot), paper_color_hex, line_spacing, orientation, is_custom
              evidence: S10 paper & template picker, Settings > Document Defaults
              confidence: high

OCRIndex      id, note_id, page_id, extracted_text, language, indexed_at
              evidence: S12 global search, S09 in-note search, help article "Handwriting Search"
              confidence: high

BackupConfig  id, provider (icloud|gdrive|dropbox|onedrive|box|webdav), mode (sync|one_way_backup), format (ntb|pdf|pdf_audio), last_synced_at, status
              evidence: S15 Settings > Connectors
              confidence: high
```

Relationships: `Folder 1-n Folder` (nested), `Folder 1-n Note`, `Note 1-n Page`, `Note 1-n AudioRecording`, `Page 1-n Stroke`, `Page 1-n TextBox`, `Page 1-n MediaObject`, `Page 1-n TapeMask`, `Note 1-n OCRIndex`.

## Feature matrix

See `features.csv`. Must: 18, should: 11, could: 4, skip: 4.

## Out of scope (cannot or should not be cloned)

- **Notability Gallery (20,000+ community templates):** User-generated/licensed content marketplace owned by Ginger Labs.
- **Notability Cloud real-time collaboration:** Proprietary multi-platform backend with live cursors; out of scope for personal/local-first core loop.
- **AI Study Suite (Smart Notes, Chat with Notes, YouTube-to-Note, AI Quizzes/Flashcards, Live Cloud Transcripts):** Server-side LLM/ASR product layer outside the core note-taking loop.
- **Notability Business / Education MDM:** Enterprise admin console and Apple School Manager licensing.

## Size

Screens 15, flows 7, entities 11. Hard parts: low-latency Apple Pencil vector ink engine (pressure + calligraphy tilt), audio-to-stroke timestamp synchronization and replay highlighting, on-device handwriting OCR indexing, smooth multi-page PDF rendering/annotation, and reliable iCloud/cloud backup. Size: L (a quarter) — or M (a few weeks) if built natively on Apple `PencilKit` + `PDFKit` + `Vision` + `AVFoundation`.
