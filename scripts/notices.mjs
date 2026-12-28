import { existsSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'

// The renderer and workers are bundled by Vite. These packages ship with
// Markup even though npm also installs them for development. Resolve each
// dependency from its importer so npm hoisting cannot change its attribution.
const bundles = {
  tailwindcss: [],
  react: [],
  'react-dom': ['scheduler'],
  zustand: ['use-sync-external-store'],
  'lucide-react': [],
  'pdfjs-dist': [],
  'pdf-lib': ['@pdf-lib/standard-fonts', '@pdf-lib/upng', 'pako', 'tslib'],
  '@pdf-lib/fontkit': ['pako'],
  'tesseract.js': [
    'tesseract.js-core', 'bmp-js', 'idb-keyval', 'is-url', 'regenerator-runtime', 'wasm-feature-detect', 'zlibjs',
  ],
}

function packageDir(name, from) {
  const resolve = createRequire(path.resolve(from, 'package.json')).resolve
  const modules = path.resolve('node_modules')
  const root = resolve.paths(name).find(dir => (dir === modules || dir.startsWith(modules + path.sep))
    && existsSync(path.join(dir, name, 'package.json')))
  if (!root) throw Error('Missing package for attribution: ' + name)
  return path.join(root, name)
}

async function read(dir, file) {
  const text = (await readFile(path.join(dir, file), 'utf8')).trim()
  if (!text) throw Error('Empty notice: ' + file)
  return text
}

const supplements = path.resolve('scripts/licenses')
export const pdfResources = ['cmaps', 'iccs', 'standard_fonts', 'wasm']

function bundledPackages() {
  const packages = new Map()
  for (const [entry, dependencies] of Object.entries(bundles)) {
    const root = packageDir(entry, process.cwd())
    packages.set(root, entry)
    for (const name of dependencies) packages.set(packageDir(name, root), name)
  }
  return packages
}

// Rollup records the resolved modules in each emitted chunk. Check the
// actual package directories so a second, nested version needs a notice too.
export function assertBundleCoverage(moduleIds) {
  const covered = bundledPackages()
  for (const id of moduleIds) {
    const file = id.replace(/^\0/, '').replaceAll('\\', '/')
    const prefix = '/node_modules/'
    const start = file.lastIndexOf(prefix)
    if (start === -1) continue
    const base = start + prefix.length
    const name = file.slice(base).match(/^(?:@[^/]+\/)?[^/]+/)?.[0]
    if (!name || !covered.has(path.normalize(file.slice(0, base) + name))) {
      throw Error('Unattributed bundled dependency: ' + id + '. Review scripts/notices.mjs.')
    }
  }
}

async function packageNotice(name, dir) {
  // The Fontkit fork omits the upstream license file from its npm tarball.
  if (name === '@pdf-lib/fontkit') return read(supplements, 'fontkit.txt')
  const license = (await readdir(dir)).find(file => /^licen[cs]e(?:-MIT|\.md|\.txt)?$/i.test(file))
  if (!license) throw Error('Missing license text for ' + name)
  const text = await read(dir, license)
  if (name !== 'pako') return text

  // Pako's top-level LICENSE contains only the MIT portion of MIT AND Zlib.
  const source = await read(dir, 'lib/zlib/inflate.js')
  const zlib = source.match(/^(?:\/\/[^\n]*\n){2,}/m)?.[0]
  if (!zlib?.includes('This notice may not be removed')) throw Error('Missing pako zlib notice')
  return text + '\n\n' + zlib.replace(/^\/\/ ?/gm, '').trim()
}

export async function collectNoticeEntries() {
  const sections = new Map()
  for (const [dir, name] of bundledPackages()) {
    const info = JSON.parse(await read(dir, 'package.json'))
    const heading = info.name + ' ' + info.version + ' · ' + info.license
    if (!sections.has(heading)) sections.set(heading, await packageNotice(name, dir))
  }

  sections.set('modern-normalize · Tailwind Preflight', await read(supplements, 'modern-normalize.txt'))
  sections.set('Source ports in pdf-lib', await read(supplements, 'pdf-lib.txt'))
  sections.set('base64-arraybuffer · MIT', await read(supplements, 'base64-arraybuffer.txt'))

  for (const folder of pdfResources) {
    const dir = path.join('node_modules/pdfjs-dist', folder)
    const files = (await readdir(dir)).filter(file => /^LICENSE(?:_|$)/.test(file)).sort()
    if (!files.length) throw Error('Missing PDF.js notices for ' + folder)
    for (const file of files) sections.set('PDF.js ' + folder + '/' + file, await read(dir, file))
  }

  sections.set('Browser helpers bundled with Fontkit and Tesseract.js', await read(supplements, 'browser-shims.txt'))
  sections.set('Tesseract.js worker', await read('node_modules/tesseract.js/dist', 'worker.min.js.LICENSE.txt'))
  // These are compiled into the OCR core and are invisible to Rollup.
  const core = JSON.parse(await read('node_modules/tesseract.js-core', 'package.json'))
  if (core.version !== '7.0.0') throw Error('Review OCR core submodules and update scripts/licenses/ocr for ' + core.version)
  for (const component of ['leptonica', 'giflib', 'libjpeg', 'libpng', 'libtiff', 'libwebp', 'openlibm', 'zlib']) {
    sections.set('OCR · ' + component, await read(supplements, 'ocr/' + component + '.txt'))
  }
  // Only the trained data is copied. The npm wrapper declares MIT while the
  // model repository distributes the actual English model under Apache-2.0.
  const model = JSON.parse(await read('node_modules/@tesseract.js-data/eng', 'package.json'))
  sections.set('English OCR model (Apache-2.0)', [
    model.name + ' ' + model.version + ' / 4.0.0_best_int/eng.traineddata.gz',
    'Integerized Tesseract model derived from https://github.com/tesseract-ocr/tessdata_best',
    'https://github.com/naptha/tessdata/blob/gh-pages/LICENSE',
    'The Apache License is included with tesseract.js-core above.',
  ].join('\n'))
  return Array.from(sections)
}

export async function collectNotices() {
  const entries = await collectNoticeEntries()
  return entries.map(([heading, text]) => heading + '\n\n' + text).join('\n\n\n') + '\n'
}
