# Component Specifications

All primitives use design tokens from `tokens.json` / `tokens.css` and Lucide icons. No raw hex or pixel values in components.

## Button
- **variants**: `primary`, `secondary`, `ghost`, `danger`, `icon`
- **sizes**: `sm` (32px), `md` (40px), `lg` (48px)
- **states**: `default`, `hover`, `active`, `focus-visible` (2px ring `accent`), `disabled`, `loading`
- **tokens**: primary (`bg-accent`, `text-on-accent`), secondary (`bg-surface`, `border`, `text`), ghost (`text-muted`, `hover:bg-surface-hover`), danger (`bg-danger`, `text-on-danger`), `radius-md`, `font-sm`
- **a11y**: native `<button>`, `aria-busy` on loading while keeping label for screen readers, `aria-label` required for `icon` variant
- **used on**: all (S01–S15)

## Floating / Docked Toolbox
- **variants**: `docked-top`, `floating-pill`, `focus-minimal`
- **sizes**: compact mobile (scrollable pill), desktop full bar (48px height)
- **states**: `expanded`, `collapsed`, `dragging`, `active-tool`
- **tokens**: `bg-surface-elevated`, `border`, `shadow-pop`, `radius-pill` (floating) / `radius-none` (docked), active tool uses `bg-accent-soft text-accent`
- **a11y**: `role="toolbar"`, `aria-pressed` on tool buttons, left/right arrow key navigation
- **used on**: S04, S11

## Tool Style & Color Tray
- **variants**: `pen-tray`, `highlighter-tray`, `eraser-tray`, `tape-tray`
- **sizes**: `w-72` popover
- **states**: `open`, `closed`, `editing-custom-color`
- **tokens**: `bg-surface-elevated`, `border`, `shadow-pop`, `radius-lg`
- **a11y**: `role="dialog"`, Escape closes, color swatches have `aria-label` and `aria-checked`
- **used on**: S05

## Note Card / Row
- **variants**: `grid-card` (page thumbnail + title + date + badge), `list-row`
- **sizes**: grid `min-w-[160px]`, list row `56px` height
- **states**: `default`, `hover`, `selected` (bulk mode), `locked`, `deleted` (days-remaining badge)
- **tokens**: `bg-surface-elevated`, `border`, `shadow-card`, `radius-md`, `text` / `text-muted`
- **a11y**: keyboard focusable card/link, checkbox for bulk selection with `aria-label`
- **used on**: S01, S12, S14

## Sidebar Folder Tree
- **variants**: `smart-view` (All Notes, Unfiled, Recently Deleted), `folder-node` (nested, color dot, lock icon)
- **sizes**: `264px` desktop sidebar, slide-over drawer at `390px` mobile
- **states**: `expanded`, `collapsed`, `active`, `locked`, `hover`
- **tokens**: `bg-surface`, `text`, `text-muted`, active item `bg-accent-soft text-accent`, `radius-sm`
- **a11y**: `role="tree"` / `treeitem` or semantic nested `<nav>` with `aria-expanded` and `aria-current="page"`
- **used on**: S01

## Audio Scrubber & Meter
- **variants**: `recording-bar` (mic level meter, elapsed timer, Stop), `playback-bar` (Play/Pause, scrubber, ±10s skip, speed `0.7x–2.0x`, recording switcher)
- **sizes**: `44px` height bar
- **states**: `idle`, `recording`, `playing`, `paused`, `permission-denied`, `error`
- **tokens**: `bg-surface-elevated`, `border`, `danger` for active recording dot, `accent` for scrubber progress
- **a11y**: `<input type="range">` scrubber with `aria-label="Audio position"`, live timer `aria-live="off"`
- **used on**: S06

## Page Thumbnail Tile
- **variants**: `single`, `multi-select`, `bookmarked`
- **sizes**: `120px × 156px` thumbnail
- **states**: `default`, `active`, `selected`, `dragging`
- **tokens**: `bg-bg`, `border`, active ring `2px accent`, `radius-sm`, `shadow-card`
- **a11y**: `aria-label="Page N"`, reorder buttons for keyboard-only reordering alongside drag-and-drop
- **used on**: S09, S11

## Search Input & Filter Bar
- **variants**: `global-library`, `in-note`
- **sizes**: `sm` (36px), `md` (40px)
- **states**: `empty`, `typing`, `filtered`, `focus-visible`
- **tokens**: `bg-surface`, `border-input`, `text`, `text-muted` placeholder, `radius-md`
- **a11y**: `<input type="search">` with visible or `aria-label`, clear button when non-empty
- **used on**: S01, S09, S12

## Popover / Action Sheet
- **variants**: `context-menu`, `modal-sheet` (responsive: bottom sheet on `390px`, centered modal/popover on `1440px`)
- **sizes**: `sm` (320px), `md` (480px), `lg` (640px)
- **states**: `open`, `closed`, `loading`, `error`
- **tokens**: `bg-surface-elevated`, `border`, `shadow-pop`, `radius-lg`
- **a11y**: `role="dialog"`, `aria-modal="true"`, focus trap, Escape to close
- **used on**: S02, S03, S07, S08, S10, S13

## Toast / Banner
- **variants**: `info`, `success`, `warning`, `danger`
- **sizes**: compact toast (`max-w-sm`) or full-width top banner
- **states**: `visible`, `dismissed`
- **tokens**: `bg-surface-elevated`, `border`, `shadow-pop`, semantic status icon (`accent` / `success` / `warning` / `danger`)
- **a11y**: `role="status"` (`aria-live="polite"`) or `role="alert"` for errors, dismiss button
- **used on**: S01, S04, S15
