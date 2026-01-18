# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Markup** is a lightweight PDF reader application inspired by Apple's Preview, built with Electron, React, PDF.js, and Tailwind CSS. The design philosophy emphasizes refined minimalism with a content-first approach.

## Tech Stack

- **Framework**: Electron + React + TypeScript
- **PDF Rendering**: PDF.js with web worker
- **Styling**: Tailwind CSS (Apple-inspired theme)
- **State Management**: Zustand
- **Persistence**: SQLite (better-sqlite3, optional dependency)
- **Build Tool**: Vite + electron-builder

## Development Commands

```bash
# Setup
npm install

# Development
npm run dev          # Start Vite dev server (renderer only)
npm run dev:electron # Start Electron (waits for Vite server)
npm start            # Run both concurrently (dev + electron)

# Build
npm run build        # TypeScript compile + Vite build + electron-builder package
npm run preview      # Preview production build

# Type Checking
npm run type-check   # TypeScript check without emitting
npm run lint         # ESLint check
```

**Development workflow**: Use `npm start` to run both Vite and Electron concurrently with hot reload.

## Architecture

### Component Hierarchy

```
App
├── Toolbar (file controls, zoom, view modes, page navigator, dirty indicator)
├── Sidebar (collapsible, thumbnails tab)
├── PDFViewer
│   └── PDFPage[] (rendered based on view mode)
│       ├── Canvas (PDF.js rendering)
│       ├── TextLayer (invisible, for selection)
│       ├── HighlightOverlay (interactive SVG overlays for user highlights)
│       ├── SearchHighlight (SVG overlays for search matches)
│       └── FloatingColorPicker (conditional, on text selection)
├── SearchBar (floating overlay, Ctrl+F)
└── HighlightContextMenu (conditional, on right-click)
```

### Zustand Stores

- **documentStore**: PDF document loading/caching, page text extraction, page dimensions
- **viewStore**: Zoom level, view mode (single/continuous/two-page), page navigation
- **searchStore**: Search query, matches with bounding boxes, case-sensitive/whole-word options
- **highlightStore**: User highlights with dirty tracking, manual save (Ctrl+S), IPC persistence
- **uiStore**: Sidebar visibility and tab state, toolbar visibility

### Electron Architecture

- **Main Process** (`electron/main/main.ts`): Window management, IPC handlers, SQLite initialization
- **Preload** (`electron/preload/preload.ts`): Safe IPC bridge using `contextBridge`
- **Renderer** (`src/`): React application running in Vite

### IPC Communication

The preload script exposes `window.electronAPI` with these methods:
- `openFileDialog()`: Show file picker dialog
- `readPdfFile(filePath)`: Read PDF file as Uint8Array from filesystem
- `saveHighlights(fileUrl, highlights)`: Save highlights to SQLite database
- `loadHighlights(fileUrl)`: Load highlights from SQLite database
- Placeholder methods for bookmarks and preferences (not yet implemented)

### PDF.js Integration

- **Worker**: Configured to use local worker file at `/pdf.worker.min.js` (served by Vite)
- **Document loading**: Supports both HTTP URLs and local file paths via IPC
- **Text extraction**: Cached per-page using `getTextContent()` API
- **Page dimensions**: Cached per-page using viewport API

### Search Implementation

The search feature performs document-wide text search with:
1. **Text extraction**: Builds full-text index from PDF.js `TextContent` objects
2. **Character mapping**: Maps each character position to its source text item for accurate bounding boxes
3. **Bounding box calculation**: Estimates character widths within text items based on heuristics (narrow chars: `iljI`, wide chars: `mwMW`, etc.)
4. **Coordinate system**: Uses PDF.js transform matrices `[scaleX, skewY, skewX, scaleY, tx, ty]` for positioning
5. **Options**: Case-sensitive and whole-word matching

### Highlighting Implementation (Phase 3)

The text highlighting feature allows users to select and annotate PDF text:

1. **Text Selection Layer**: Uses PDF.js `renderTextLayer()` to create invisible, selectable text overlays positioned exactly over PDF text. Browser handles selection natively.

2. **Selection Detection**: `useTextSelection` hook monitors `selectionchange` events and converts browser selection ranges to PDF coordinates.

3. **Coordinate Transformation**:
   - Browser selection: Client coordinates (top-left origin)
   - PDF storage: PDF coordinates (bottom-left origin)
   - SVG rendering: Viewport coordinates (top-left origin, scaled)
   - Formula: `y_pdf = pageHeight - (y_client / scale) - (height / scale)`

4. **Highlight Rendering**: `HighlightOverlay` component renders SVG rectangles with:
   - 5 color options: yellow, green, blue, pink, orange
   - 40% opacity with `mix-blend-mode: multiply` for natural color blending
   - Interactive (`pointer-events-auto`) for click and right-click events

5. **Color Picker**: Floating popup appears above text selection with 5 color buttons. Auto-positions above/below based on available viewport space.

6. **Context Menu**: Right-click on highlight shows menu with:
   - Change Color → Opens color picker
   - Copy Text → Uses `navigator.clipboard.writeText()`
   - Delete → Removes highlight from store

7. **Persistence**:
   - Manual save with Ctrl+S (user-controlled, not auto-save)
   - Dirty state tracking with orange dot (●) indicator in toolbar
   - IPC handlers communicate with SQLite database
   - Highlights stored as JSON-serialized rects array
   - Graceful fallback to in-memory when better-sqlite3 unavailable

8. **State Management**: `highlightStore` uses Zustand with:
   - `highlights: Map<string, Highlight>` - All highlights by UUID
   - `highlightsByPage: Map<number, string[]>` - Page index for fast lookup
   - `isDirty: boolean` - Track unsaved changes
   - Auto-loads highlights when opening document
   - Prompts to save on document close if dirty

## Project Structure

```
markup/
├── electron/
│   ├── main/main.ts          # Main process, IPC handlers, window management
│   ├── preload/preload.ts    # Context bridge for secure IPC
│   └── db/database.ts        # SQLite schema initialization
├── src/
│   ├── App.tsx               # Root component with layout
│   ├── main.tsx              # React entry point
│   ├── components/
│   │   ├── PDFViewer/        # PDF rendering components
│   │   │   ├── PDFViewer.tsx # Main viewer container with scroll handling
│   │   │   ├── PDFPage.tsx   # Individual page canvas rendering
│   │   │   └── SearchHighlight.tsx # SVG highlight overlays
│   │   ├── SearchBar/        # Search UI (Ctrl+F)
│   │   ├── Sidebar/          # Collapsible sidebar (thumbnails)
│   │   └── Toolbar/          # Top toolbar (file, zoom, navigation)
│   ├── stores/               # Zustand state management
│   │   ├── documentStore.ts  # PDF document state
│   │   ├── viewStore.ts      # View/zoom/page state
│   │   ├── searchStore.ts    # Search state and logic
│   │   └── uiStore.ts        # UI visibility state
│   ├── hooks/
│   │   └── useKeyboardShortcuts.ts # Global keyboard shortcuts
│   └── types/index.ts        # TypeScript type definitions
├── public/
│   └── pdf.worker.min.js     # PDF.js web worker
├── dist/                     # Built renderer files (Vite output)
├── dist-electron/            # Built Electron files
│   ├── main/                 # Compiled main process
│   └── preload/              # Compiled preload script
└── vite.config.ts            # Vite + electron plugin configuration
```

## Database Schema (SQLite)

Located in `electron/db/database.ts`. Currently initialized but not actively used (persistence features pending):

```sql
files (id, file_url, file_name, last_opened, last_page, last_zoom)
highlights (id, file_id, page_num, text, color, rects, timestamp)
bookmarks (id, file_id, page_num, title, note, order_index, timestamp)
preferences (key, value)
```

Note: `better-sqlite3` is an optional dependency - if not installed, database features are disabled gracefully.

## Current Feature Status

### Implemented (Phase 1, 2 & 3)
- PDF viewing with zoom and navigation
- Multiple zoom modes (fit-width, fit-height, fit-page, custom %)
- View modes (single page, continuous scroll, two-page spread)
- Keyboard shortcuts for all navigation and zoom actions
- File open dialog with file system reading
- Text search with real-time highlighting
- Search options: case-sensitive, whole-word matching
- Search navigation: next/previous match with match counter
- Text highlighting with manual persistence (Ctrl+S)
- Floating color picker with 5 colors (yellow, green, blue, pink, orange)
- Highlight rendering with color blending (multiply blend mode)
- Right-click context menu (change color, copy text, delete)
- Dirty state tracking with visual indicator
- Save prompt on document close
- highlightStore with Zustand state management
- Database integration via IPC (in-memory without better-sqlite3)

### Not Yet Implemented
- **Phase 4**: Bookmarks with notes (no bookmarkStore yet)
- **Phase 5**: Polish, animations, optimization
- **Database persistence**: Requires better-sqlite3 native build (currently in-memory only)

## Design Principles

1. **Content-first**: PDF dominates viewport, minimal chrome
2. **Progressive disclosure**: Advanced features hidden until needed
3. **Keyboard-centric**: All features accessible via keyboard shortcuts
4. **Smooth interactions**: Clean state transitions
5. **Apple-inspired aesthetics**: Clean interface, generous whitespace

## Implementation Notes

### View Mode Rendering
- **Continuous**: Renders all pages sequentially in a scrollable container. Tracks visible page via scroll event.
- **Single**: Renders only the current page. Page changes via navigation buttons/shortcuts.
- **Two-page**: Renders current page and next page side-by-side.

### Page Tracking
In continuous mode, the viewer calculates which page is most visible based on viewport intersection area and updates `currentPage` accordingly.

### Search Coordinate Mapping
Search highlights use PDF coordinate space. The bounding box calculation:
1. Maps each character to its source text item
2. Uses PDF.js transform matrix for absolute positioning
3. Estimates character widths using heuristics (narrow: `iljI`, wide: `mwMW`, etc.)
4. Normalizes estimated widths to match actual text item width

### Electron Security
- `contextIsolation: true` - Renderer and preload have separate contexts
- `nodeIntegration: false` - Node.js disabled in renderer
- `webSecurity: true` - Standard web security enforced
- All IPC communication through explicit `contextBridge` API

### Development vs Production
- Development: Loads from `http://localhost:5173` (Vite dev server), opens DevTools automatically
- Production: Loads from `dist/index.html` (built files)

## Keyboard Shortcuts

| Action | Shortcut |
|--------|----------|
| Open file | `Ctrl+O` / `Cmd+O` |
| Find | `Ctrl+F` / `Cmd+F` |
| Toggle sidebar | `Ctrl+\` / `Cmd+\` |
| Zoom in | `Ctrl++` / `Cmd++` |
| Zoom out | `Ctrl+-` / `Cmd+-` |
| Reset zoom | `Ctrl+0` / `Cmd+0` |
| Fit to width | `Ctrl+1` / `Cmd+1` |
| Fit to page | `Ctrl+2` / `Cmd+2` |
| Next page | `→` or `Page Down` |
| Previous page | `←` or `Page Up` |
| First page | `Home` |
| Last page | `End` |

## Common Issues

### PDF.js Worker Not Found
Ensure `public/pdf.worker.min.js` exists. The worker path is configured in `documentStore.ts` as `/pdf.worker.min.js` (served by Vite from public directory).

### better-sqlite3 Installation Issues
This is an optional dependency with native bindings. If installation fails, the app will work without persistence features. Check logs for "better-sqlite3 not available" message.

### Type Errors in Electron Modules
Vite config externalizes `better-sqlite3` to prevent bundling native modules. If you add other native dependencies, add them to `vite.config.ts` rollupOptions.external array.
