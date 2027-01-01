# <img src="public/icon.svg" width="38" height="38" alt="" align="center"> Markup

[![CI](https://github.com/afoll/markup/actions/workflows/ci.yml/badge.svg)](https://github.com/afoll/markup/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Markup is a desktop PDF reader for working through long documents. Open several PDFs in tabs or keep a book and its endnotes side by side. Share an annotated PDF with other readers or export your notes as Markdown. For scanned documents, run English OCR offline and save a searchable copy.

**[Download Markup for Windows x64](https://github.com/afoll/markup/releases/latest)** · Choose the installer or extract the portable ZIP and run `Markup.exe`. Both builds are unsigned and use the same local library.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/reader-dark.png">
  <img src="docs/reader.png" alt="Markup 1.7.2 showing an annotated PDF with page thumbnails on the left and a list of highlights, underlines and strikethroughs on the right">
</picture>

[Reader guide and shortcuts](docs/reader.md) · [Changes](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Privacy and security](SECURITY.md)

## Try it from source

Use Node.js 24 and npm. Windows x64 is the tested desktop target. The source tree does not include installers.

```sh
git clone https://github.com/afoll/markup.git
cd markup
npm ci
npm start
```

The first run may download Electron. Drag a PDF into the window or press **Ctrl+O**. Press **?** for keyboard shortcuts. Development builds have their own library.

## Reading and annotation

- Choose **⋯ → Appearance** for Light, Dark or System. Pick **Sepia** for warm paper in any theme or **Original** to keep photos and charts in their original colors.
- Open several PDFs with **Ctrl+O** or drag them into the reader. Use **Ctrl+Tab** to switch tabs without losing your place.
- Choose **⋯ → View side by side** to see two parts of the same PDF. Each window scrolls and zooms independently. Both share annotations and bookmarks.
- Under **Layout**, choose **Single page** or **Two pages**. Toggle **Continuous scrolling** to scroll through the document or turn one page or spread at a time.
- Use **Ctrl+F** to find text, **Ctrl+Enter** to select a result and **Ctrl+B** to bookmark the passage.
- Select text to highlight (**Ctrl+H**), underline (**Ctrl+U**) or strike through (**Ctrl+Shift+X**). Click a mark to change its style or color.
- Press **Ctrl+M** and click on the page to pin a comment, or select a passage first. Press **Ctrl+Enter** to save.
- Open **Outline** on the left to search the PDF’s chapters. Follow embedded links and press **Alt+←** to jump back. Web links ask for confirmation.
- [Group bookmarks under collapsible headings](docs/reader.md#organize-bookmarks). Select several to move them together. Use **⋯** to change a title’s color, bold or italic. Browse **Text marks** and **Comments** on the right.
- Press **Ctrl+Shift+S** to [save an annotated PDF](docs/reader.md#save-an-annotated-pdf) with the text marks, comments and bookmarks you choose. You can include bookmark notes and recognized text. The original stays unchanged.
- Press **Ctrl+E** to export text marks, comments, bookmarks and notes as Markdown.
- If a scan has missing or garbled text, choose **⋯ → Recognize text** and check **Recognize pages that already have text**. [Try one page, select a range or switch back to the original](docs/reader.md#replace-garbled-or-incomplete-text).
- Choose **⋯ → Save searchable PDF** to share OCR. Markup rebuilds pages that use OCR in place of existing text so recipients get one searchable layer. Check names, numbers and quotations against the original.

## Files and privacy

Each local PDF can be up to 500 MB. Text recognition runs on the device. Identical copies share annotations, even after a move or rename. Revised files have separate records. Both PDF export options require an unsigned, unencrypted document.

Markup keeps paths, marked passages and notes in a local SQLite database, including passages from protected files. Recognized text is cached locally by default for documents that open without a password prompt. See [storage and limits](docs/reader.md#storage-and-limits) before sharing files or backing up your library.

## Build and verify

| Command | What it does |
| --- | --- |
| `npm run check` | Lints, runs unit tests, type-checks and builds the app |
| `npm run preview` | Opens the compiled app after a build |
| `npm run smoke` | Builds and exercises Electron offline with a disposable profile and generated PDFs |
| `npm run release:win` | Builds the Windows x64 installer and ZIP, compares their contents and tests the extracted app |

Local Windows builds go to `release/<version>/` and are unsigned by default. See [the build instructions](CONTRIBUTING.md#windows-packages) and [architecture notes](docs/architecture.md) for details.

## License

Markup is available under the [MIT license](LICENSE). Open **About Markup** on the start screen or in the reader’s **⋯** menu to see the version and browse third-party notices offline. Choose **Check for updates** to compare your version with the latest GitHub release. Downloads and installation are manual. The Windows installation folder also contains `THIRD-PARTY-NOTICES.txt` and the Electron and Chromium licenses.
