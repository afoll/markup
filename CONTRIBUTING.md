# Contributing to Markup

Use [issues](https://github.com/afoll/markup/issues) for reproducible bugs and design proposals. Describe the reading workflow you want to improve. For security concerns, follow [SECURITY.md](SECURITY.md).

## Local setup

**Cloned before the 1.7.1 history cleanup?** Save any unpublished changes, clone the repository into a new folder and apply your changes there. Merging an older branch directly can bring removed files back into the public history. Existing release tags point to the same source trees under new commit IDs.

Use Node.js 24 and npm. Run `npm ci` in a fresh clone, then `npm start`. Vite launches Electron and serves the renderer on the loopback interface. One command starts both processes. Development and preview use a separate **Markup Development** profile.

See [How Markup works](docs/architecture.md) for the process boundaries, page coordinates and autosave flow. Preserve compatibility with existing libraries. Use a temporary database to test a migration.

## Before opening a pull request

1. Keep the change focused. Include a regression test for a bug when possible.
2. Run `npm run check` for lint, unit tests, type checks and a production build.
3. On Windows, run `npm run smoke` to exercise the built application in a disposable profile. Set `MARKUP_FULL_OCR=1` to recognize all pages of the generated scan. The tests use invented examples and a blank password-protected fixture. Screenshots stay in `dist/screens/`.
4. Run `npm audit --audit-level=high` and review the full report, including build dependencies. Update the lockfile with npm when changing packages. If a dependency ships in the reader, update [the notice collector](scripts/notices.mjs).
5. Check the diff for personal information, generated packages and unrelated changes. Use generated examples when sharing a screenshot or reproducing a PDF issue. Include the checks you ran and any gaps in your pull request.

## Third-party notices

The About dialog and `THIRD-PARTY-NOTICES.txt` use the same [notice collector](scripts/notices.mjs). Production builds check the modules in each emitted JavaScript chunk against the packages in that list. Review copied files, CSS, WebAssembly and code embedded in upstream packages separately. Keep supplemental notices and their sources in [scripts/licenses](scripts/licenses). When upgrading the OCR core, check the libraries enabled in its upstream build before updating the version guard.

## App icon

[Dog-ear](public/icon.svg) is the editable logo. The folded page forms the Labrador’s ear. The welcome screen, About dialog and favicon use this SVG, which follows the light or dark theme.

For the native window and package icons, export [public/icon.png](public/icon.png) from the light design at 1024 × 1024 with a transparent background. Place a 4-unit `#fcfcfd` stroke with round joins behind the profile in the 96-unit viewBox. The visible 2-unit edge keeps the dog distinct on dark desktops. Electron Builder generates the Windows icon sizes from the PNG.

## Windows packages

Run `npm run release:win` on Windows x64 to build and verify both packages. The command compares all extracted files, runs the smoke test against the installer payload and writes `SHA256SUMS.txt` after success. It does not publish, register the app or test the Windows installer wizard. The first build may download Electron and packaging tools. Set `ELECTRON_BUILDER_CACHE` to override the default cache at `release/builder-cache`.

For a local test of an unpacked executable, run this in PowerShell after packaging.

```powershell
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$env:MARKUP_EXE = (Resolve-Path "release/$version/win-unpacked/Markup.exe").Path
try { node tests/smoke.mjs } finally { Remove-Item Env:MARKUP_EXE }
```

Contributions are covered by the [MIT license](LICENSE). Include the source and license for any new third-party material.
