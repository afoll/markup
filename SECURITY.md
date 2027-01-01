# Security and privacy

## Reporting a vulnerability

Check the [repository security page](https://github.com/afoll/markup/security) for **Report a vulnerability**. If private reporting is unavailable, open an issue requesting a private contact channel. Leave the details out of the public issue.

In private, include the version or commit, operating system, affected workflow, impact and a minimal reproduction using synthetic data. Avoid sending real documents, passwords, library databases or personal paths. This project does not promise a fixed response time or support window.

## Local data

- Markup runs PDF rendering and English OCR on your computer. The release build bundles the workers, fonts and recognition model. Installing dependencies and building from source require downloads.
- **Check for updates** makes a manual HTTPS request to GitHub’s public releases API. GitHub receives the usual network information, including your IP address. Markup sends no document contents, paths, annotations or account credentials. The release page opens in your browser only when you choose it.
- Following a PDF’s web link shows a confirmation with the host and full address. If you approve, Markup passes the URL to your default browser. A link can include tracking information. Markup limits these requests to HTTP and HTTPS and blocks local file links, custom protocols and embedded launch commands.
- The SQLite library holds paths, content fingerprints, text marks, bookmarks, comments, notes, preferences and reading positions in plain text. Clearing the recent list hides entries while leaving their library records intact. Marked passages can include content from password-protected PDFs.
- Recognized text can be saved in the app profile using IndexedDB. Turn off local saving to keep new results in memory. Password prompts automatically disable the persistent OCR cache for that document. See the [reader guide](docs/reader.md) for clearing saved recognition data.
- Annotated copies retain the source PDF’s contents, metadata and existing annotations. Shared highlights, underlines and strikethroughs include their selected text. Shared comments include their full text. Bookmark notes and cached OCR are opt-in for this export. Text marks cannot redact information.
- A searchable copy includes extractable text. Active overrides rebuild the visible content of affected pages with new OCR. Existing annotations, previously quoted text and document metadata can still contain information from the original. Rebuilding cannot safely redact a PDF. Review PDF and Markdown exports before sharing.

## Dependency review

The renderer bundles libraries listed under `devDependencies`. Audit the **full** lockfile. CI runs `npm audit --audit-level=high` on Linux. Version overrides for tar, semver and minimatch cover build dependencies. Recheck their compatibility during dependency updates and run the Windows package test before removing or changing them.

The current Electron Builder 26 dependency tree still includes legacy `glob` through its ASAR and Windows packaging tools. The [glob advisory](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) concerns ignore patterns in paths containing braces. These dependencies are used in packaging. Build from a clean checkout in a simple directory and inspect the resulting package contents. Review the pins again when the callers support the updated glob API.
