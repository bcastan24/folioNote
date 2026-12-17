# Architecture: FolioNote (a local-first rebuild of Notability's core features)

## Stack

| layer | choice | why |
| --- | --- | --- |
| web / PWA | Next.js (App Router) + TypeScript | Mobile-first responsive PWA, instant local preview, easily wrapped by Capacitor or Tauri v2 Mobile later |
| styling | Tailwind CSS + CSS custom properties (`replica/design/tokens.json`) | Token-driven, zero raw hex in components, fast responsive layouts (`390px` mobile to `1440px` desktop) |
| compute core | Rust crate (`crates/ink-engine`) compiled to WebAssembly (`wasm32-unknown-unknown`) | High-efficiency stroke smoothing (Catmull-Rom / pressure & calligraphy ribbon geometry), bounding-box/lasso polygon hit-testing, and fast in-memory full-text search |
| database | Local-first IndexedDB (structured stores via `idb` wrapper) + `replica/schema.sql` | Zero-latency offline storage, no user accounts or cloud backend required |
| files / blobs | Browser OPFS (Origin Private File System) with IndexedDB blob fallback | Stores multi-hundred-page PDFs, WebM/PCM audio recordings, and inserted images without bloating JSON records |
| PDF & OCR | `pdfjs-dist` (rendering/text extraction) + `tesseract.js` / Canvas export | Client-side PDF page rendering, text layer indexing, and PDF/PNG/RTF export |
| audio | Web Audio API + `MediaRecorder` | Real-time mic level meter, timestamped audio recording, and `0.7x–2.0x` variable-speed replay |
| auth / lock | Local WebCrypto PBKDF2 passcode hash per locked folder | Private folder locking offline without external auth servers |
| hosting | Static / local Next.js PWA (installable on iOS/Android/Desktop) | Works 100% offline with Service Worker caching |

## Schema

Tables: 11 (mirrored as IndexedDB object stores in the local data layer). Access rules: Local-first single-device ownership; locked folders (`is_locked = true`) gate note/page reads behind an unlocked session token in memory verified against `lock_hash`.

See [schema.sql](file:///c:/Users/messi/.gemini/antigravity/scratch/notability-clone/replica/schema.sql) for the full DDL, foreign keys, `on delete` rules, check constraints, and indexes.

Hard constraints from recon:
- **Unique sibling folder names**: `idx_folders_sibling_name` prevents duplicate folder names under the same parent (`S02` duplicate-name error).
- **Ordered pages per note**: `unique (note_id, page_index)` ensures atomic reorder/insert/delete without page collisions (`S09`).
- **30-day trash retention**: `notes.deleted_at` marks soft-deleted notes; queries filter `deleted_at is null` for Library (`S01`) and `deleted_at is not null` for Recently Deleted (`S14`), purging expired notes on app startup.
- **Audio-to-ink sync**: `strokes`, `text_boxes`, and `media_objects` store `(audio_recording_id, audio_timestamp_ms)` so Hand-mode tap-to-jump and Note Replay highlighting work deterministically even if audio is later deleted (`on delete set null`).

## Data Layer & Client Routes

Because the app is local-first (IndexedDB + OPFS + Rust/WASM), routes map to App Router views and typed data-layer operations (`src/lib/data/`) rather than remote HTTP endpoints.

### App Routes (Screens)

| route | screen ID | purpose |
| --- | --- | --- |
| `/` | S01, S02, S03, S12, S14 | Library Home (sidebar folders, All/Unfiled/Trash, list/grid, search/filter, folder modal, passcode unlock) |
| `/notes/[id]` | S04, S05, S06, S07, S08, S09, S10, S11, S13 | Note Editor Canvas (toolbox, style tray, audio bar, insert menu, lasso convert, page manager, paper/templates, split view, export) |
| `/settings` | S15 | Settings & Connectors (defaults, gestures, OCR language, local backup/export archive, storage usage) |
| `/design` | — | Isolated component primitive & design token showcase (`replica-design` Step 4) |

### Data-Layer Operations (by Flow)

| operation | does | caller | input | output | flow |
| --- | --- | --- | --- | --- | --- |
| `listFolders()` / `upsertFolder()` / `deleteFolder()` | CRUD for nested color-coded folders | Library / S02 | `FolderInput` | `Folder[]` / `Folder` | F01 |
| `verifyFolderPasscode()` | Verify PBKDF2 hash & unlock folder in session | S03 | `folderId, passcode` | `boolean` | F01 |
| `listNotes()` / `createNote()` / `updateNote()` | Browse, create, favorite, move, or soft-delete notes | S01 / S04 | `NoteFilter` / `NoteInput` | `Note[]` / `Note` | F01 |
| `purgeExpiredTrash()` | Permanently delete notes where `deleted_at < now - 30d` | App init / S14 | `—` | `number` (purged count) | F01 |
| `listPages()` / `addPage()` / `reorderPages()` / `rotatePage()` | Manage pages & templates inside a note | S04 / S09 / S10 | `noteId, pageOps` | `Page[]` | F05 |
| `saveStroke()` / `deleteStrokes()` / `updateStrokes()` | Persist compact ink blobs + bounding boxes | S04 / S08 | `StrokeInput[]` | `Stroke[]` | F01, F04 |
| `wasm.smooth_stroke()` / `wasm.lasso_hit_test()` | Rust/WASM Catmull-Rom ribbon & polygon selection | S04 / S08 | `Float32Array` points / polygon | `Float32Array` vertices / `string[]` IDs | F01, F04 |
| `saveAudioRecording()` / `getAudioBlob()` | Store/load audio recording in OPFS + metadata | S06 | `noteId, Blob, durationMs` | `AudioRecording` | F02 |
| `importPdfToNote()` | Parse PDF pages via `pdfjs-dist`, store PDF in OPFS, create `Page` rows | S07 | `noteId, File, marginMode` | `Page[]` | F03 |
| `indexPageText()` / `searchNotes()` | Rust/WASM fast search across titles, typed text, PDF text, OCR | S09 / S12 | `query, folderId?` | `SearchMatch[]` | F06 |
| `exportNote()` | Generate PDF, PNG zip, RTF, or `.folionote` JSON+assets bundle | S13 | `noteId, format, options` | `Blob` | F07 |

Webhooks in: none (local-first). Webhooks out: none.
Background jobs (in-browser):
- `trash-cleanup`: runs on app boot to purge notes soft-deleted >30 days ago.
- `ocr-indexer`: idle `requestIdleCallback` / Web Worker queue extracting PDF text and handwritten canvas OCR into `ocr_index`.

## The parts that bite

- **Low-latency ink & calligraphy geometry**: Pointer Events (`getCoalescedEvents()`) can fire at 120–240Hz; React state cannot re-render per point. Ink must render immediately onto a high-DPI HTML5 `<canvas>` and commit smoothed geometry via Rust/WASM on pointer-up (and incrementally during stroke).
- **Audio-to-ink timestamp sync**: `MediaRecorder` startup latency varies across browsers (~50–150ms); record `performance.now()` anchor when `MediaRecorder.onstart` fires and compute `audio_timestamp_ms = performance.now() - recordingStartMs` so replay highlights stay locked to audio.
- **Large multi-hundred-page PDFs**: Decoding all pages at once crashes mobile tabs; virtualize page rendering with `IntersectionObserver` and an LRU canvas cache of ±2 pages around the viewport, storing the raw PDF once in OPFS.
- **IndexedDB quota & binary blobs**: Storing base64 strings in IndexedDB bloats memory; store binary PDFs, audio, and images in OPFS (or raw `Blob`s) and keep only keys in IndexedDB.
- **Time zones**: Store all timestamps in UTC (`new Date().toISOString()`) and format in the user's local timezone for display and 30-day trash countdowns.

## Build order

1. **Vertical slice**: Create/open a note (`S01` -> `S04`), pick Pen/Color (`S05`), draw pressure-sensitive strokes rendered through the Rust/WASM engine, persist to IndexedDB, reload and see the strokes.
   - Screens: `S01`, `S04`, `S05`
   - Stores: `folders`, `notes`, `pages`, `strokes`, `templates`
   - Operations: `createNote`, `listNotes`, `saveStroke`, `wasm.smooth_stroke`
2. **Must-haves**:
   - Library & Folders (`S01`, `S02`, `S14` Trash 30-day retention)
   - Ink & Editor (`S04`, `S05`, `S08` Lasso move/resize/recolor/duplicate, Rich TextBox, Highlighter, Partial/Whole Eraser)
   - Audio Sync (`S06` record with level meter/timer, Note Replay synced to ink/text, Hand-mode tap-to-jump)
   - PDF & Scan (`S07` PDF import + camera/image scan)
   - Pages, Search & Export (`S09` Page Manager, `S12` Global/In-Note Search, `S13` Export PDF/PNG/Archive)
3. **Should-haves**:
   - `S03` Locked Folders (passcode), `S05` Calligraphy pen, `S07` Stickers/Sticky notes, `S08` Handwriting-to-text/math, `S10` Paper templates & narrow margins, `S11` Multi-Note Split View, `S04` Tape tool, `S06` 0.7x–2.0x speed & ±10s skip, `S15` Settings & local backup archive.
4. **Could-haves**:
   - Laser pointer, Focus mode, custom covers, version snapshots.
