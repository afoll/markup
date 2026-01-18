# Markup

A lightweight, beautiful PDF reader inspired by Apple's Preview.

## Features

### Phase 1 (Current) ✅
- PDF viewing with zoom and navigation
- Multiple zoom modes (fit width, fit height, fit page, custom %)
- View modes (single page, continuous scroll, two-page spread)
- Keyboard shortcuts for navigation and zoom
- File open dialog
- Clean, minimalist UI

### Coming Soon
- **Phase 2**: Text search with real-time highlighting
- **Phase 3**: Text highlighting with persistence
- **Phase 4**: Bookmarks with notes
- **Phase 5**: Polish, animations, and optimization

## Tech Stack

- **Electron** - Desktop app framework
- **React** + **TypeScript** - UI framework
- **Vite** - Build tool
- **PDF.js** - PDF rendering
- **Tailwind CSS** - Styling
- **Zustand** - State management
- **SQLite** - Local data persistence

## Getting Started

### Prerequisites

- Node.js 18 or higher
- npm or yarn

### Installation

```bash
# Install dependencies
npm install
```

### Development

```bash
# Start development server (with hot reload)
npm run dev
```

This will:
1. Start the Vite dev server for the React app
2. Launch Electron with the app loaded
3. Open DevTools automatically

### Building

```bash
# Type check
npm run type-check

# Build for production
npm run build

# Create distributable packages
npm run package
```

The distributable packages will be in `release/` directory.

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

## Project Structure

```
markup/
├── electron/              # Electron main and preload processes
│   ├── main/             # Main process
│   ├── preload/          # Preload scripts
│   └── db/               # SQLite database
├── src/                  # React application
│   ├── components/       # UI components
│   ├── stores/           # Zustand state stores
│   ├── hooks/            # Custom React hooks
│   ├── types/            # TypeScript type definitions
│   └── App.tsx           # Root component
├── dist/                 # Built renderer files
├── dist-electron/        # Built Electron files
└── release/              # Distributable packages
```

## Development Phases

This project is being built incrementally:

1. **Phase 1 (Current)**: Foundation - Basic PDF viewer ✅
2. **Phase 2**: Search functionality
3. **Phase 3**: Highlighting system
4. **Phase 4**: Bookmarks
5. **Phase 5**: Polish and optimization

See [CLAUDE.md](CLAUDE.md) for detailed architecture and implementation notes.

## License

MIT
