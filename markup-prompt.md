# Markup: A Lightweight PDF Reader

Build **Markup**, a lightweight, intuitive, and beautiful PDF reader application inspired by Apple's Preview. The goal is refined minimalism—clean, fast, and delightful to use.

## Design Philosophy

**Aesthetic Direction: Refined Minimalism (Apple-inspired)**
- Clean, airy interface with generous whitespace
- Subtle shadows and depth rather than hard borders
- Smooth, purposeful animations (page transitions, panel slides, hover states)
- Neutral color palette (whites, light grays) with accent colors reserved for highlights and interactive elements
- Typography: Use SF Pro or similar system fonts for UI; prioritize readability
- Icons: Simple, monoline icons (consider Lucide or Heroicons)

**Key Principles:**
1. Content-first: The PDF should dominate the viewport; chrome should fade away
2. Progressive disclosure: Advanced features hidden until needed
3. Instant feedback: Every interaction should feel responsive
4. Keyboard-centric: Power users should never need the mouse

## Technical Stack

Use **Electron** with:
- **React** for UI components
- **PDF.js** (Mozilla's library) for PDF rendering
- **Tailwind CSS** for styling
- **Zustand** or similar for lightweight state management
- Local storage or SQLite for persisting highlights, bookmarks, and preferences

## Core Features

### 1. PDF Viewing & Navigation

**Viewport:**
- Clean, distraction-free reading area
- Thin, elegant toolbar at top (auto-hides option)
- Optional sidebar for thumbnails/bookmarks/highlights (collapsible)

**View Modes:**
- Single page view
- Continuous scroll (default)
- Two-page spread (for books)

**Zoom Controls:**
- Fit to page height
- Fit to page width
- Fit entire page
- Percentage zoom (50%, 75%, 100%, 125%, 150%, 200%, custom)
- Pinch-to-zoom support (trackpad)
- `Cmd/Ctrl + +/-` for zoom
- `Cmd/Ctrl + 0` to reset zoom

**Navigation:**
- Smooth scrolling with momentum
- Page number indicator (current/total)
- Click page indicator to jump to specific page
- Arrow keys for page-by-page navigation
- `Home/End` for first/last page
- Thumbnail sidebar for visual navigation

### 2. Find in Document (`Ctrl+F` / `Cmd+F`)

**Search Bar:**
- Appears as floating overlay at top-right (similar to browser find)
- Shows match count: "3 of 47 matches"
- Previous/Next navigation buttons + keyboard shortcuts (`Enter`, `Shift+Enter`)
- `Escape` to close

**Behavior:**
- Real-time highlighting as user types
- Scroll to first match automatically
- Highlight all matches with subtle background color
- Current match highlighted distinctly
- Case-sensitive toggle option
- Whole word match toggle option

### 3. Highlighting System (`Ctrl+H` / `Cmd+H`)

**Creating Highlights:**
- **Method 1**: Select text, press `Ctrl+H` to highlight with current color
- **Method 2**: Select text, right-click context menu → "Highlight" with color picker
- **Method 3**: Toggle highlight mode via toolbar; clicking/dragging highlights automatically

**Highlight Colors:**
- Yellow (default), Green, Blue, Pink, Orange
- Small color palette appears on highlight creation or in toolbar
- Remember last-used color

**Highlight Panel (Sidebar Tab):**
- Toggle with `Ctrl+Shift+H` or sidebar icon
- List all highlights chronologically or by page
- Each entry shows:
  - Color indicator
  - Highlighted text preview (truncated)
  - Page number
  - Timestamp
- Click entry to navigate to that highlight
- Right-click to delete or change color
- Search/filter highlights

**Visual Style:**
- Semi-transparent highlight overlay on text
- Subtle animation on creation
- Hover state shows delete/edit options

### 4. Bookmarks System (`Ctrl+B` / `Cmd+B`)

**Creating Bookmarks:**
- Press `Ctrl+B` to bookmark current page/position
- Modal appears to add optional title/note
- Default title: "Page X" or selected text snippet if text is selected

**Bookmark Panel (Sidebar Tab):**
- List all bookmarks with:
  - Custom title
  - Page number
  - Note preview (if exists)
  - Timestamp
- Click to navigate
- Drag to reorder
- Right-click to edit/delete
- Search bookmarks

**Quick Access:**
- Keyboard shortcut `Ctrl+Shift+B` to open bookmark panel
- Show bookmark indicator in page margin or thumbnail

### 5. Sidebar

**Three Tabs:**
1. **Thumbnails**: Page previews for visual navigation
2. **Bookmarks**: All saved bookmarks
3. **Highlights**: All highlights with navigation

**Behavior:**
- Collapsible (`Ctrl+\` or button)
- Resizable width
- Smooth slide animation
- Remember state between sessions

## Keyboard Shortcuts Summary

| Action | Shortcut |
|--------|----------|
| Open file | `Ctrl+O` |
| Find | `Ctrl+F` |
| Highlight selection | `Ctrl+H` |
| Add bookmark | `Ctrl+B` |
| Toggle sidebar | `Ctrl+\` |
| Zoom in | `Ctrl++` |
| Zoom out | `Ctrl+-` |
| Reset zoom | `Ctrl+0` |
| Fit width | `Ctrl+1` |
| Fit page | `Ctrl+2` |
| Next page | `→` or `Page Down` |
| Previous page | `←` or `Page Up` |
| First page | `Home` |
| Last page | `End` |
| Close search/panel | `Escape` |

## File Structure Suggestion

```
markup/
├── src/
│   ├── main/              # Electron main process
│   │   └── main.ts
│   ├── renderer/          # React app
│   │   ├── components/
│   │   │   ├── PDFViewer/
│   │   │   ├── Toolbar/
│   │   │   ├── Sidebar/
│   │   │   ├── SearchBar/
│   │   │   ├── HighlightPanel/
│   │   │   └── BookmarkPanel/
│   │   ├── hooks/
│   │   ├── stores/        # Zustand stores
│   │   ├── utils/
│   │   └── App.tsx
│   └── preload/
├── public/
├── package.json
└── electron-builder.json
```

## Implementation Priority

**Phase 1: Foundation**
1. Electron + React + Tailwind setup
2. Basic PDF rendering with PDF.js
3. Zoom and scroll controls
4. View modes (single, continuous)

**Phase 2: Search**
1. Find bar UI
2. Text search implementation
3. Match highlighting and navigation

**Phase 3: Highlights**
1. Text selection detection
2. Highlight creation and rendering
3. Color picker
4. Highlight panel with navigation
5. Persistence (localStorage or SQLite)

**Phase 4: Bookmarks**
1. Bookmark creation with notes
2. Bookmark panel
3. Navigation and management
4. Persistence

**Phase 5: Polish**
1. Animations and transitions
2. Keyboard shortcut refinement
3. Preferences/settings
4. Performance optimization
5. Edge cases and error handling

## Quality Standards

- **Performance**: Should handle 500+ page PDFs smoothly
- **Memory**: Virtualize page rendering (only render visible pages + buffer)
- **Accessibility**: Proper ARIA labels, keyboard navigation
- **Persistence**: All highlights/bookmarks saved automatically
- **Error handling**: Graceful handling of corrupted PDFs, missing fonts

## Out of Scope (for v1)

- Annotation tools (freehand drawing, shapes)
- Form filling
- Digital signatures
- Multi-document tabs
- Cloud sync
- PDF editing/modification

---

Build this incrementally, testing each feature thoroughly before moving to the next. Prioritize a smooth, polished experience over feature completeness.
