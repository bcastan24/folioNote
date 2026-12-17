# Test Plan: FolioNote (Notability Clone)

Generated from `replica/recon.md` flows (`F01`–`F07`).

## F01: Create a note, handwrite, and save
- **F01-H1** (Happy): Click `New Note` on Library (`/`), draw a stroke on the canvas, reload page, verify stroke & note persist in IndexedDB.
- **F01-E1** (Edge): Create folder with empty name or duplicate sibling name -> inline error shown, not saved.
- **F01-E2** (Edge): Mobile viewport (`390x844`) -> sidebar collapses to drawer, canvas & toolbox fit without horizontal overflow.
- **F01-E3** (Edge): Fast consecutive strokes (12+) -> all strokes captured and persisted without dropping.
- **F01-E4** (Edge): Stylus (`pointerType: "pen"`) consecutive strokes -> all strokes captured, Palm Rejection auto-activates.
- **F01-E5** (Edge): WebKit `getCoalescedEvents()` returning `[]` on `pen` `pointermove` -> falls back to `[nativeEvt]` so stroke points are not lost.
- **F01-E6** (Edge): Dark Mode toggle -> surrounding UI darkens (`data-theme="dark"`), note page background remains white/paper color.
- **F01-N1** (Negative): Open `/note?id=nonexistent` -> shows "Note not found" state with Back to Library CTA.

## F02: Record audio and replay synced to ink
- **F02-H1** (Happy): Audio bar renders `Record` button; in-note recording state attaches timestamps to strokes.
- **F02-N1** (Negative): Microphone permission denied -> shows clear error banner without crashing editor.

## F03: Import or scan a PDF and annotate with margins
- **F03-H1** (Happy): Import PDF CTA on Library / Insert Menu creates PDF-backed pages and indexes extracted text.
- **F03-N1** (Negative): Invalid/corrupt PDF upload -> shows error toast without crashing.

## F04: Lasso handwriting and convert to text or math
- **F04-H1** (Happy): Select Lasso tool, circle strokes, floating pill appears; Duplicate keeps selection on duplicate; Recolor opens palette and clears selection on pick; Convert to Math creates math object.
- **F04-E1** (Edge): Narrow viewport (`390x844`) -> floating Lasso pill wraps/fits within viewport without clipping Delete/Close buttons.

## F05: Manage pages and compare two notes side-by-side
- **F05-H1** (Happy): Open Page Manager (`S09`), add a page, rotate, bookmark, reorder, and delete a page.
- **F05-H2** (Happy): Open Split View (`S11`), select second note, verify dual-pane render and close.

## F06: Search handwritten and PDF notes
- **F06-H1** (Happy): Type query in Library search bar -> shows matching note titles and text snippets; clicking jumps to `/note?id=...`.
- **F06-N1** (Negative): Search query matching note inside locked folder -> hidden until folder is unlocked (`1234`).
- **F06-N2** (Negative): Wrong passcode on locked folder (`S03`) -> shows "Incorrect passcode" error.

## F07: Export note or run local backup
- **F07-H1** (Happy): Open Export modal (`S13`), export PDF / PNG / RTF / `.folionote` archive.
- **F07-H2** (Happy): Move note to Recently Deleted (`S14`), verify days-remaining badge, recover note back to Library.
