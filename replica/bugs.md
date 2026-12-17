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

### BUG-02: Physical iPad `.ipa` crashes immediately on launch when sideloaded via AltStore
- **Severity**: S1 (on physical iPad via AltStore; worked in Xcode iPad Mini 6th gen Simulator)
- **Steps**: Build unsigned `FolioNote.ipa` on GitHub Actions (`xcodebuild archive` with `CODE_SIGNING_ALLOWED=NO`), install via AltStore on iPad 6th gen (iPadOS 16.6.1), tap app icon.
- **Expected**: App opens to Library (`/`).
- **Actual**: App crashes immediately on launch.
- **To Check / Workarounds**:
  1. Verify **Settings → Privacy & Security → Developer Mode** is **ON** on the iPad (iPadOS 16+ kills sideloaded apps on launch if Developer Mode is off).
  2. Try **Sideloadly** (`sideloadly.io`) on Windows instead of AltStore, as Sideloadly injects signing entitlements for unsigned archives that lack an `embedded.mobileprovision`.
  3. On macOS, open `ios/App/App.xcodeproj` in Xcode and run directly with your Apple ID Team selected.
