# Changelog

## 1.10.0

- Redo English OCR on pages with garbled or incomplete text. Choose a page, a range or the whole document. Switch between the original text and OCR without running recognition again.
- Find, copying and new text marks use the selected text. Saved choices follow the document across windows. Earlier annotations keep their saved quotations.
- Searchable and annotated PDF copies can rebuild pages with replacement OCR, keeping a single searchable layer. Markup shows which pages will be rebuilt before saving. Ordinary scans retain their original images.

## 1.9.0

- Browse and search the PDF’s own chapters in **Outline**. Follow embedded links to other pages, footnotes and endnotes. **Alt+←** returns to your reading position and **Alt+→** goes forward. Web links show a confirmation before opening in your browser.
- Organize personal bookmarks under collapsible headings and subheadings. Select a range or all visible bookmarks to move them together. Search finds entries in closed groups. Removing a heading keeps its contents.
- Keep your bookmark hierarchy in annotated PDF copies and Markdown exports. Existing bookmarks start at the top level.

## 1.8.0

- Choose **Single page** or **Two pages** under **Layout** and turn **Continuous scrolling** on or off independently. With scrolling off, turn one page or spread at a time with the wheel or arrow keys.
- Choose **Sepia** in **Appearance** to read on warm paper with light or dark controls. Pages and thumbnails change together. Saved PDFs keep their original colors.
- Choose **Check for updates** in the reader’s **⋯** menu or **About Markup** to compare your version with the latest release on GitHub. Downloads and installation stay manual.

## 1.7.2

- Meet Dog-ear, Markup’s new logo. A folded page forms the Labrador’s blue ear. The logo follows the light or dark theme on the welcome screen and in **About Markup**.
- Look for the new icon in the Windows installer, on the desktop and in the taskbar. A light outline keeps it visible against dark backgrounds.

## 1.7.1

- Open **About Markup** on the start screen or in the reader’s **⋯** menu to check the version and browse licenses offline.
- Check reading preferences and annotations before saving, including edits merged from another window. Invalid changes leave the saved annotations intact.
- Include PDF.js’s color profile for offline CMYK rendering and handle PDF filenames that start with a hyphen.
- Expand attribution for the interface, PDF tools and OCR libraries. The Windows release checks verify the license files in both downloads.

## 1.7.0

- Underline selected text with **Ctrl+U** or strike it through with **Ctrl+Shift+X**. Each tool also works on recognized text and can stay on for repeated selections.
- Click a mark to change its style or color. Filter highlights, underlines and strikethroughs by style or color in the right-hand **Text marks** panel.
- Choose which types of marks to include in an annotated PDF. Other PDF readers can display them as standard annotations. Markdown exports identify the style of each marked passage.

## 1.6.0

- Fix a white window that could appear while resizing a PDF, including a second view or a tab moved to its own window.
- Choose **Light**, **Dark** or **System** in **Appearance**. All windows share the setting. In dark mode, you can keep PDF pages and thumbnails in their original colors.

## 1.5.0

- Choose **Save annotated PDF** or press **Ctrl+Shift+S** to share a copy with standard PDF highlights, comments and bookmarks. The original stays unchanged.
- Pick which types of annotations to include. Optionally add bookmark notes as margin comments and include text already recognized on scans.

## 1.4.0

- Pin a comment to any spot on a page or beside a selection. Find comments by text, edit them in place and include them in Markdown exports.
- Choose a bookmark title color and toggle bold and italic, including on existing bookmarks.
- Keep Pages and Bookmarks on the left and Highlights and Comments on the right. Resize or hide either panel independently.

## 1.3.1

- Smooth small PDF text on standard-density displays and remove colored edges around letters on Windows.
- Match page rendering to the monitor's physical pixels at fractional zoom and redraw when moving between displays with different scaling.

## 1.3.0

- Open multiple PDFs in tabs and move a tab into its own window. Use Ctrl+T for a new tab and Ctrl+Shift+T to toggle the toolbar.
- Read two passages of the same PDF in independent windows. Choose **View side by side** to arrange them automatically or press Ctrl+Shift+N to open the second view.
- Share annotations between views while keeping each view's scroll position, search and zoom independent. The first open view sets the saved reading position.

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
