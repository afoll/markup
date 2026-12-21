# Markup

[![CI](https://github.com/afoll/markup/actions/workflows/ci.yml/badge.svg)](https://github.com/afoll/markup/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Markup is a desktop PDF reader for working through long documents. Find a passage, highlight it, add a bookmark and export your notes as Markdown. For scanned documents, run English OCR offline and save a searchable copy you can open in another reader.

![Markup showing a selected passage and five highlight colors in a sample gardening guide](docs/reader.png)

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

- Switch between continuous scrolling, single pages and two-page spreads. Only nearby pages and thumbnails are rendered.
- Use **Ctrl+F** to find text. Press **Ctrl+Enter** to select a result, then **Ctrl+H** to highlight it or **Ctrl+B** to bookmark the passage.
- Press **Ctrl+E** to export highlights and bookmark notes. Markup saves annotations locally and leaves the original PDF unchanged.
- Choose **⋯ → Save searchable PDF** to make a copy with selectable text. Markup reuses previous OCR and can recognize any remaining scans. Check names, numbers and quotations against the original.

## Files and privacy

Open one local PDF at a time, up to 500 MB. Text recognition runs on the device. Identical copies share annotations, even after a move or rename. Revised files have separate records. Searchable PDF export requires an unsigned, unencrypted document.

Markup keeps paths, highlights and notes in a local SQLite database, including passages from protected files. Recognized text is cached locally by default for documents that open without a password prompt. See [storage and limits](docs/reader.md#storage-and-limits) before sharing files or backing up your library.

## Build and verify

| Command | What it does |
| --- | --- |
| `npm run check` | Lints, runs unit tests, type-checks and builds the app |
| `npm run preview` | Opens the compiled app after a build |
| `npm run smoke` | Builds and exercises Electron offline with a disposable profile and generated PDFs |
| `npm run release:win` | Builds the Windows x64 installer and ZIP, compares their contents and tests the extracted app |

Local Windows builds go to `release/<version>/` and are unsigned by default. See [the build instructions](CONTRIBUTING.md#windows-packages) and [architecture notes](docs/architecture.md) for details.

## License

Markup is available under the [MIT license](LICENSE). Packages include separate notices for third-party code, fonts and OCR data.
