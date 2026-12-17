# Build Log: FolioNote

| screen | date | status | notes |
| --- | --- | --- | --- |
| Design (`/design`) | 2026-12-15 | done | Isolated primitive showcase built from `tokens.json` (20/20 WCAG AA pairs passing). |
| S01 Library (Home) | 2026-12-15 | done | Responsive sidebar/drawer, grid & list views, sort, seed data, PDF import CTA. |
| S02 Folder Management Sheet | 2026-12-15 | done | Create/rename/color-code/nest/lock/delete folders with duplicate-name check. |
| S03 Locked Folder Unlock | 2026-12-15 | done | WebCrypto PBKDF2 passcode gate (`1234` for seeded Personal Journal). |
| S04 Note Editor (Canvas) | 2026-12-15 | done | Multi-page canvas backed by Rust/WASM `ink_engine.wasm` and IndexedDB. |
| S05 Toolbox Style & Preset Tray | 2026-12-15 | done | 48 custom colors, stroke width slider, calligraphy, partial/whole eraser, tape sizes. |
| S06 Audio Recording & Replay Bar | 2026-12-15 | done | MediaRecorder + Web Audio level meter, timer, speed `0.7x–2.0x`, ±10s skip, ink tap-to-jump. |
| S07 Media & Insert Menu | 2026-12-15 | partial | Photo, camera scan, sticky note, sticker, PDF import; camera edge-crop to PDF not yet wired. |
| S08 Lasso Selection & Convert Menu | 2026-12-15 | partial | Rust/WASM polygon selection + recolor/duplicate/delete/convert; drag-move/resize pending. |
| S09 Content / Page Manager | 2026-12-15 | done | Thumbnail grid, filter, add, reorder, duplicate, rotate, bookmark, delete. |
| S10 Paper & Template Picker | 2026-12-15 | done | Blank/ruled/grid/dot patterns, paper colors, standard/narrow margins. |
| S11 Multi-Note Split View | 2026-12-15 | done | Side-by-side (desktop) / stacked (mobile) secondary note viewer. |
| S12 Global Search & Filter | 2026-12-15 | done | Searches titles, typed text, and extracted PDF text across unlocked folders. |
| S13 Export & Share Sheet | 2026-12-15 | done | Client-side export to PDF, PNG (single or zip), RTF, and `.folionote` archive. |
| S14 Recently Deleted (Trash) | 2026-12-15 | done | 30-day retention countdown, recover, purge, and auto-cleanup on boot. |
| S15 Settings & Connectors | 2026-12-15 | partial | Default paper/margins, gestures, local `.folionote` archive backup; cloud OAuth connectors skipped for local-first. |
