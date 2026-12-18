# Component Specifications

All primitives use design tokens from `tokens.json` / `tokens.css` and Lucide icons. No raw hex or pixel values in UI components.

## Button
- **variants**: `primary`, `secondary`, `ghost`, `danger`, `icon`
- **sizes**: `sm` (32px), `md` (40px), `lg` (48px)
- **states**: `default`, `hover`, `active`, `focus-visible` (2px ring `accent`), `disabled`, `loading`
- **tokens**: primary (`bg-accent`, `text-on-accent`), secondary (`bg-surface`, `border`, `text`), ghost (`text-muted`, `hover:bg-surface-hover`), danger (`bg-danger`, `text-on-danger`), `radius-md`, `font-sm`
- **a11y**: native `<button>`, `aria-busy` on loading while keeping label for screen readers, `aria-label` required for `icon` variant
- **used on**: all (S01–S16)

## Floating / Docked Toolbox
- **variants**: `docked-top`, `floating-pill`, `focus-minimal`
- **sizes**: compact mobile (scrollable pill), desktop full bar (48px height)
- **states**: `expanded`, `collapsed`, `active-tool`, `presentation-hidden`
- **tokens**: `bg-surface-elevated`, `border`, `shadow-pop`, `radius-pill`, active tool uses `bg-accent text-on-accent` (or `bg-accent-soft text-accent` in showcase)
- **a11y**: `role="toolbar"`, `aria-pressed` on tool buttons, left/right scrollable with accessible labels
- **used on**: S04, S11

## Tool Style & Color Tray
- **variants**: `pen-tray` (width + solid/dashed/dotted style + 48 colors + hold-to-snap toggle), `highlighter-tray`, `eraser-tray` (partial/whole + auto-deselect toggle), `tape-tray`
- **sizes**: `w-72` popover
- **states**: `open`, `closed`, `editing-custom-color`
- **tokens**: `bg-surface-elevated`, `border`, `shadow-pop`, `radius-lg`
- **a11y**: `role="dialog"`, Escape closes, color swatches have `aria-label` and `aria-checked`
- **used on**: S05

## Zoom Control Pill & Zoom View Box
- **variants**: `zoom-pill` (`-`, percentage reset `100%`, `+`, `Fit`, `Zoom View` toggle), `zoom-view-pane` (bottom magnified writing canvas + page target frame + `Auto` / `Next` advance controls)
- **sizes**: pill `h-9` floating bottom-right; Zoom View pane `h-48`–`h-56` docked bottom
- **states**: `default` (50%–400%), `pinching`, `zoom-view-open`, `auto-advancing`, `hidden` (focus/presentation mode)
- **tokens**: `bg-surface-elevated`, `border`, `shadow-pop`, `radius-pill` / `radius-lg`, target frame `border-accent bg-accent-soft/20`
- **a11y**: `role="group"` with `aria-label="Zoom controls"`, `aria-label` on zoom out/in/reset/fit/zoom-view buttons
- **used on**: S04, S16

## Ruler Overlay
- **variants**: `metric-cm`, `imperial-in`
- **sizes**: `w-[420px] h-14` interactive straightedge
- **states**: `hidden`, `active`, `dragging`, `rotating`
- **tokens**: `bg-surface-elevated/95`, `border`, `shadow-pop`, `text`, `font-mono` angle readout (`0°–359°`)
- **a11y**: `role="region"`, `aria-label="Ruler overlay"`, keyboard/button angle step (`-15°`, `+15°`, `0°`) alongside touch drag/rotate handles
- **used on**: S04

## Note Card / Row
- **variants**: `grid-card` (page thumbnail + title + favorite star + date + badge), `list-row`
- **sizes**: grid `min-w-[160px]`, list row `56px` height
- **states**: `default`, `hover`, `favorited`, `selected`, `locked`, `deleted` (days-remaining badge)
- **tokens**: `bg-surface-elevated`, `border`, `shadow-card`, `radius-md`, `text` / `text-muted`, star `text-warning`
- **a11y**: keyboard focusable card/link, favorite toggle `<button aria-pressed>`
- **used on**: S01, S12, S14

## Sidebar Folder Tree
- **variants**: `smart-view` (All Notes, Favorites, Unfiled, Recently Deleted), `folder-node` (nested, color dot, lock icon)
- **sizes**: `264px` desktop sidebar, slide-over drawer at `390px` mobile
- **states**: `expanded`, `collapsed`, `active`, `locked`, `hover`
- **tokens**: `bg-surface`, `text`, `text-muted`, active item `bg-accent-soft text-accent`, `radius-sm`
- **a11y**: semantic `<nav>` with `aria-current="page"` on active view
- **used on**: S01

## Audio Scrubber & Meter
- **variants**: `recording-bar` (mic level meter, elapsed timer, Stop), `playback-bar` (Play/Pause, scrubber, ±10s skip, speed `0.7x–2.0x`, recording switcher, rename/split clip)
- **sizes**: `44px` height bar
- **states**: `idle`, `recording`, `playing`, `paused`, `permission-denied`, `error`
- **tokens**: `bg-surface-elevated`, `border`, `danger` for active recording dot, `accent` for scrubber progress
- **a11y**: `<input type="range">` scrubber with `aria-label="Audio scrubber"`
- **used on**: S06

## Page Thumbnail Tile & Outline Row
- **variants**: `single`, `multi-select`, `bookmarked`, `outline-heading`
- **sizes**: `120px × 156px` thumbnail; `36px` outline row
- **states**: `default`, `active`, `selected`, `bookmarked`, `dragging`
- **tokens**: `bg-bg`, `border`, active ring `2px accent`, `radius-sm`, `shadow-card`
- **a11y**: `aria-label="Page N"`, reorder buttons for keyboard-only reordering alongside tab switcher (`Pages | Bookmarks | Outline`)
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
