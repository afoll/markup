# How Markup works

## Runtime boundaries

- The Electron main process owns file access, single-instance handling and the SQLite library. Keep the existing user data location and schema compatible. SQLite comes from Electron's Node runtime.
- Each native Electron `BaseWindow` hosts a sandboxed `WebContentsView` for each tab. Switching hides the inactive view and moving a tab transfers its existing view. Each renderer owns its PDF.js worker, selection, search, layout and scrolling. The main process routes commands by sending frame and manages native close requests for every tab.
- The main process computes a SHA-256 fingerprint while opening a PDF. Associate it with the path only after PDF.js successfully parses the file. A legacy path gains its fingerprint on first open. Identical copies share the same record. Writes use the fingerprint bound to the tab, even if a file is moved or replaced while it is open.
- `electron/api.d.ts` defines the contract for `electron/preload/preload.ts` and the renderer. The sandboxed preload exposes specific operations. File reads are limited to PDFs opened via native selection, drop, launch arguments or recent history.
- Vite bundles all renderer dependencies. Production uses relative URLs and loads `dist/index.html` directly. The PDF.js worker URL is imported from the same package as the renderer. Vite ships the fonts, CMaps, WASM resources and offline English OCR assets. Update the third-party notices in `scripts/notices.mjs` when changing bundled dependencies.
- Vite handles development startup. Set `VITE_SKIP_ELECTRON_LAUNCH=1` if a test harness owns the Electron process. Only development builds accept `VITE_DEV_SERVER_URL`. The main process allows loopback HTTP origins and checks the sending frame against the original entry URL. Source builds use a separate profile by default.

## Reader state

- `src/lib/documentActions.ts` opens the PDF assigned to a tab. A failed open leaves other tabs intact. A second view starts at the requested page and fraction. Only the first open view writes the saved reading position for its fingerprint.
- `src/lib/persistence.ts` serializes annotation snapshots. Only the matching snapshot may clear the dirty flag. Reading position and preference changes are debounced and flushed before closing. Failed annotation writes require retry or explicit discard.
- The main process sends each committed SQLite revision to other views of the same PDF. When a writer has an older revision, `electron/main/annotations.ts` merges only the changes relative to that view's last snapshot. Incoming changes wait for local edits and pending writes to finish and invalidate stale undo history.
- `src/components/PDFViewer/pageLayout.ts` calculates positions for all pages from measured or estimated dimensions. Only the visible window plus a buffer gets canvases and text layers. Explicit jumps use the view store's navigation request. Passive scrolling updates the current page and reading position without triggering a jump. Bookmarks and reading positions store a page number and a fraction from the top of the page.
- PDF pages use the physical pixel dimensions reported by ResizeObserver. Below 2× display scaling, Markup renders at twice the measured width and height when the temporary canvas fits within 12 million pixels and 8,192 pixels per side. It downsamples once before displaying the page. This leaves the text layer and annotation coordinates independent of display resolution.
- Annotations use unscaled page coordinates with a bottom-left origin. Find uses character offsets mapped to mounted text nodes and Chromium's CSS Highlight API. Keep search indexing and text layer extraction consistent.
- A comment has an anchor point in the same coordinates as highlights. Its marker stays a fixed size on screen. Bookmark titles carry optional color, bold and italic fields. SQLite stores comments separately and migrates older bookmarks in place. Concurrent edits merge each formatting field independently and preserve conflicting text.
- Each view keeps separate navigation and annotation panels. At narrow widths the last active panel takes precedence without changing the saved widths. On upgrade a legacy Highlights sidebar moves to the right.
- `src/lib/history.ts` tracks immutable annotation snapshots for undo and redo. The history is local to the open document. Markdown export formats the current snapshots and writes only to a user-selected Markdown file.
- `src/lib/recognition.ts` runs OCR one page at a time. The results use the same text format as PDF.js. Persistent OCR data lives in IndexedDB under the PDF fingerprint and page number. Keep recognized text in memory when the user opts out of caching or a password was requested.
- Searchable PDF export uses the open document bytes, OCR word geometry and the local Liberation Sans font. A dedicated renderer worker runs pdf-lib to add invisible text. Only the main process chooses and writes the destination through a native dialog. Preserve the source guard and atomic writes in `electron/main/exportFile.ts`. Set `MARKUP_FULL_OCR=1` to exercise multi-page OCR in the smoke test.

## Verification

Run `npm run release:win` on Windows to lint, run unit tests, type-check, build and compare the installer and ZIP. It runs the Electron smoke test against the extracted installer with an isolated profile and writes checksums after success. Use `npm run smoke` for a quicker check against a local build. Keep generated screenshots, installers and test databases out of Git.
