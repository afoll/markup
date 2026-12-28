import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import builder from 'electron-builder'
import { collectNotices } from './notices.mjs'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const verify = process.argv.includes('--verify-windows')
if (verify) assert.equal(process.platform, 'win32', 'Run Windows release checks on Windows')

// Keep build tools out of the app and reuse the verified downloads on rebuild.
process.env.ELECTRON_BUILDER_CACHE ??= path.resolve('release/builder-cache')
// Use the native compiler in Builder's verified NSIS bundle. The Windows
// batch wrapper re-parses quotes in -XOutFile and version metadata.
if (process.platform === 'win32' && !process.env.ELECTRON_BUILDER_NSIS_DIR) {
  const { getMakeNsisPath } = await import('app-builder-lib/out/toolsets/windows.js')
  const { toolsets } = JSON.parse(await readFile('electron-builder.json', 'utf8'))
  const compiler = await getMakeNsisPath(toolsets.nsis)
  if (compiler.path.endsWith('.cmd')) {
    process.env.ELECTRON_BUILDER_NSIS_DIR = path.join(path.dirname(compiler.path), 'windows')
  }
}
const options = { publish: 'never' }
if (verify) options.targets = builder.Platform.WINDOWS.createTarget(['nsis', 'zip'], builder.Arch.x64)
const notices = await collectNotices()
await writeFile('dist/THIRD-PARTY-NOTICES.txt', notices)
// An interrupted rebuild must not leave checksums for older packages.
if (process.platform === 'win32') await rm(path.join('release', version, 'SHA256SUMS.txt'), { force: true })
await builder.build(options)

async function digest(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

async function inventory(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  return entries.filter(item => item.isFile())
    .map(entry => path.relative(dir, path.join(entry.parentPath, entry.name))).sort()
}

async function verifyWindows() {
  // Reuse the packager's own pinned binary. NSIS embeds the app as a 7z
  // archive, so it can be tested without registering anything on this PC.
  const { getPath7za } = await import('app-builder-lib/out/toolsets/7zip.js')
  const archive = await getPath7za()
  const dir = path.resolve('release', version)
  const setup = 'Markup-Setup-' + version + '.exe'
  const zip = 'Markup-' + version + '-win-x64.zip'
  const temp = await mkdtemp(path.join(tmpdir(), 'markup-release-'))
  const app = path.join(temp, 'installer')
  const portable = path.join(temp, 'zip')
  try {
    execFileSync(archive, ['x', '-t7z', path.join(dir, setup), '-o' + app], { windowsHide: true })
    execFileSync(archive, ['x', '-tzip', path.join(dir, zip), '-o' + portable], { windowsHide: true })
    const files = await inventory(app)
    assert.deepEqual(files, await inventory(portable), 'Installer and ZIP contain different files')
    for (const name of ['LICENSE', 'LICENSE.electron.txt', 'LICENSES.chromium.html', 'THIRD-PARTY-NOTICES.txt']) {
      assert.ok(files.includes(name), 'Missing ' + name + ' in the Windows release')
    }
    assert.equal(await readFile(path.join(app, 'THIRD-PARTY-NOTICES.txt'), 'utf8'), notices)
    assert.equal(await digest(path.join(app, 'LICENSE')), await digest('LICENSE'))
    for (const relative of files) {
      assert.equal(await digest(path.join(app, relative)), await digest(path.join(portable, relative)), relative)
    }
    console.log('Matched all ' + files.length + ' files in both packages. Testing the installer payload.')
    execFileSync(process.execPath, ['tests/smoke.mjs'], {
      env: { ...process.env, MARKUP_EXE: path.join(app, 'Markup.exe') },
      stdio: 'inherit',
    })
    const sums = await Promise.all([setup, zip].map(async name => (await digest(path.join(dir, name))) + '  ' + name))
    await writeFile(path.join(dir, 'SHA256SUMS.txt'), sums.join('\n') + '\n')
    console.log('Verified Windows x64 release in ' + dir)
  } finally {
    assert.equal(path.dirname(path.resolve(temp)), path.resolve(tmpdir()))
    assert.match(path.basename(temp), /^markup-release-[\w-]{6}$/)
    await rm(temp, { recursive: true, force: true, maxRetries: 5 })
  }
}

if (verify) await verifyWindows()
