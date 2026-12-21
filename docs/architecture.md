# How Markup works

## Runtime boundaries

- The Electron main process owns file access, single-instance handling and the SQLite library. Keep the existing user data location and schema compatible. SQLite comes from Electron's Node runtime.
- The main process computes a SHA-256 fingerprint while opening a PDF. Associate it with the path only after PDF.js successfully parses the file and pending edits to the previous PDF are saved. A legacy path gains its fingerprint on first open. Identical copies share the same record.
- `electron/api.d.ts` defines the contract for `electron/preload/preload.ts` and the renderer. The sandboxed preload exposes specific operations. File reads are limited to PDFs opened via native selection, drop, launch arguments or recent history.
- Vite bundles all renderer dependencies. Production uses relative URLs and loads `dist/index.html` directly. The PDF.js worker URL is imported from the same package as the renderer. Vite ships the fonts, CMaps, WASM resources and offline English OCR assets. Update the third-party notices in `scripts/notices.mjs` when changing bundled dependencies.
- Vite handles development startup. Set `VITE_SKIP_ELECTRON_LAUNCH=1` if a test harness owns the Electron process. Only development builds accept `VITE_DEV_SERVER_URL`. The main process allows loopback HTTP origins and checks the sending frame against the original entry URL. Source builds use a separate profile by default.

## Reader state

- `src/lib/documentActions.ts` prepares the next PDF and reads saved data before replacing the current session. On failure the existing document stays open.
- `src/lib/persistence.ts` serializes annotation snapshots. Only the matching snapshot may clear the dirty flag. Reading position and preferences are debounced and flushed before closing. Failed annotation writes require retry or explicit discard.
- `src/components/PDFViewer/pageLayout.ts` calculates positions for all pages from measured or estimated dimensions. Only the visible window plus a buffer gets canvases and text layers. Explicit jumps use the view store's navigation request. Passive scrolling updates the current page and reading position without triggering a jump. Bookmarks and reading positions store a page number and a fraction from the top of the page.
- Annotations use unscaled page coordinates with a bottom-left origin. Find uses character offsets mapped to mounted text nodes and Chromium's CSS Highlight API. Keep search indexing and text layer extraction consistent.
- `src/lib/history.ts` tracks immutable annotation snapshots for undo and redo. The history is local to the open document. Markdown export formats the current snapshots and writes only to a user-selected Markdown file.
- `src/lib/recognition.ts` runs OCR one page at a time. The results use the same text format as PDF.js. Persistent OCR data lives in IndexedDB under the PDF fingerprint and page number. Keep recognized text in memory when the user opts out of caching or a password was requested.
- Searchable PDF export uses the open document bytes, OCR word geometry and the local Liberation Sans font. A dedicated renderer worker runs pdf-lib to add invisible text. Only the main process chooses and writes the destination through a native dialog. Preserve the source guard and atomic writes in `electron/main/exportFile.ts`. Set `MARKUP_FULL_OCR=1` to exercise multi-page OCR in the smoke test.

## Verification

Run `npm run release:win` on Windows to lint, run unit tests, type-check, build and compare the installer and ZIP. It runs the Electron smoke test against the extracted installer with an isolated profile and writes checksums after success. Use `npm run smoke` for a quicker check against a local build. Keep generated screenshots, installers and test databases out of Git.
