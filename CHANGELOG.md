# Changelog

## 1.2.1

- Development and preview use their own profile to keep local edits separate from an installed library.
- Added a clean Windows build check, Linux unit checks and synthetic PDFs for offline tests.
- Updated build dependencies and added packaged license notices for code, fonts and the English recognition model.

## 1.2.0

- Save a separate searchable PDF from previously recognized text or immediately after OCR. The exported copy preserves the original page graphics.
- Added checks for rotated and cropped pages, text selection alignment and attempts to overwrite the source.

## 1.1.0

- Added offline English OCR, Markdown export and undo and redo for annotations.
- Reading positions and bookmarks remember the passage within a page. Byte-identical copies share the same library record.
- Open previously annotated PDFs once at the original location before moving them so Markup can associate the existing notes with their contents.

## 1.0.0

- Added a virtualized PDF viewer, thumbnails, search, highlights, bookmarks and local autosave.
