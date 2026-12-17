# Bug Report: FolioNote

## Summary
- **Automated E2E (`e2e/flows.spec.ts`)**: 5/5 passed in 3.0s against the static `out/` bundle (`trailingSlash: true`), 0 console/page errors.
- **Open S1**: 1 (iOS `.ipa` launch crash on physical iPad via AltStore — cannot be reproduced on Windows; Simulator on macOS previously ran without crashing).

---

## Bugs

### BUG-01: Static `/note?id=...` navigation without `trailingSlash`
- **Severity**: S3
- **Steps**: Serve `out/` with a standard static HTTP server (`python -m http.server`) and open `/note?id=...` directly.
- **Expected**: Loads `/note/index.html` cleanly without 404/301 ambiguity.
- **Actual**: Without `trailingSlash: true`, Next.js emits `out/note.html` instead of `out/note/index.html`.
- **Fix**: Added `trailingSlash: true` in `next.config.mjs`, rebuilt `out/`, and verified all 5 Playwright tests pass.

### BUG-05: WebKit `getCoalescedEvents()` empty array & missed `pointerup` / auto-palm-lock
- **Severity**: S1
- **Steps**: Draw with stylus on iPadOS `WKWebView` where `getCoalescedEvents()` returns `[]` or `setPointerCapture` fails, or use a stylus that alternates `pen`/`touch` events.
- **Expected**: All strokes render and persist without dropping.
- **Actual**: Empty `getCoalescedEvents()` dropped `pointermove` points; silent auto-enable of `applePencilOnly` could block mixed `touch` stylus events; missed `pointerup` could leave `drawingRef` active until the next stroke overwrote it.
- **Fix**: Added `[nativeEvt]` fallback when `getCoalescedEvents()` returns `[]`, added `window` `pointerup`/`pointercancel` fallback listener per stroke, and made `Pencil Only` a manual toggle instead of auto-locking on first `pen` event. Verified with `F01-E4` and `F01-E5` in `e2e/flows.spec.ts`.

### BUG-04: Stylus (`pointerType === "pen"`) drops every other stroke on iPadOS
- **Severity**: S1
- **Steps**: Write consecutive strokes using Apple Pencil / stylus on iPadOS (even slowly).
- **Expected**: Every stylus stroke renders and saves reliably.
- **Actual**: Every other stylus stroke was dropped, while finger strokes worked normally.
- **Root Causes**:
  1. `onTouchStart` counted `stylus` touches alongside `direct` finger/palm touches, triggering `suppressStrokeRef = true` when palm + stylus or sequential stylus touches overlapped.
  2. `setPointerCapture` on `pen` pointers in iOS WebKit can throw `NotFoundError` and abort `pointerdown`.
  3. Missing `e.preventDefault()` on `touchstart` for `touchType === "stylus"` allowed iOS WebKit Scribble/gesture recognizer to intercept alternating stylus strokes.
- **Fix**: Excluded `touchType === "stylus"` from multi-touch gesture counting, ensured `pointerType === "pen"` is never blocked by `suppressStrokeRef`, wrapped `setPointerCapture` in `try/catch`, and prevented default WebKit gesture interception on stylus `touchstart`. Verified with `F01-E4` in `e2e/flows.spec.ts`.

### BUG-03: Fast handwriting drops strokes and glitches on iPad
- **Severity**: S1
- **Steps**: Write 10+ consecutive strokes rapidly on a page with Apple Pencil or finger.
- **Expected**: Every stroke renders smoothly at 120Hz and persists without dropping.
- **Actual**: Strokes glitched or disappeared mid-writing.
- **Root Causes**:
  1. `redrawInk()` re-tessellated every saved stroke on the page via WASM on every `pointermove` frame.
  2. `onDataChange()` triggered a full IndexedDB `loadAll()` reload on every `pointerup`, racing with the next stroke.
  3. Stale `activePointersRef` / `suppressStrokeRef` state could cancel fast consecutive strokes.
- **Fix**: Split `PageCanvas` into a cached saved-ink canvas (`inkCanvasRef` + `ribbonCacheRef`) and an O(1) active-stroke overlay canvas (`activeCanvasRef`), added optimistic stroke commits (`onStrokeAdded` / `onStrokeRemoved`), and isolated single-pointer stroke tracking (`activePointerIdRef`). Verified with `F01-E3` in `e2e/flows.spec.ts`.

### BUG-02: Physical iPad `.ipa` crashes immediately on launch when sideloaded via AltStore
- **Severity**: S1 (on physical iPad via AltStore; worked in Xcode iPad Mini 6th gen Simulator)
- **Steps**: Build unsigned `FolioNote.ipa` on GitHub Actions (`xcodebuild archive` with `CODE_SIGNING_ALLOWED=NO`), install via AltStore on iPad 6th gen (iPadOS 16.6.1), tap app icon.
- **Expected**: App opens to Library (`/`).
- **Actual**: App crashes immediately on launch.
- **To Check / Workarounds**:
  1. Verify **Settings → Privacy & Security → Developer Mode** is **ON** on the iPad (iPadOS 16+ kills sideloaded apps on launch if Developer Mode is off).
  2. Try **Sideloadly** (`sideloadly.io`) on Windows instead of AltStore, as Sideloadly injects signing entitlements for unsigned archives that lack an `embedded.mobileprovision`.
  3. On macOS, open `ios/App/App.xcodeproj` in Xcode and run directly with your Apple ID Team selected.
