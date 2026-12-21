import { randomUUID } from 'node:crypto'
import { lstat, open, rename, stat, unlink } from 'node:fs/promises'
import path from 'node:path'

export const MAX_PDF_BYTES = 500 * 1024 * 1024

async function existingFile(filePath: string) {
  try {
    const info = await lstat(filePath, { bigint: true })
    if (!info.isFile() || info.nlink !== 1n) throw new Error('Choose a regular file or a new file name.')
    return info
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

export async function writeMarkdown(filePath: string, content: string) {
  await writeExport(filePath, content, '.md')
}

export async function writeSearchablePdf(source: string, filePath: string, data: Uint8Array) {
  if (!(data instanceof Uint8Array)) throw new Error('Invalid PDF data.')
  if (data.byteLength > MAX_PDF_BYTES) throw new Error('The searchable PDF exceeds the 500 MB size limit.')
  const pdf = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  if (!/^%PDF-[12]\.\d/.test(pdf.toString('latin1', 0, 8)) ||
      !/%%EOF\s*$/.test(pdf.subarray(-128).toString('latin1'))) {
    throw new Error('The searchable PDF is incomplete. No file was saved.')
  }
  await writeExport(filePath, pdf, '.pdf', source)
}

// The chooser supplies the path. Write beside the destination and replace it
// only after a successful flush, without following links to other documents.
async function writeExport(filePath: string, content: string | Uint8Array, extension: '.md' | '.pdf', source?: string) {
  if (!path.isAbsolute(filePath) || path.extname(filePath).toLowerCase() !== extension ||
      (process.platform === 'win32' && filePath.slice(path.parse(filePath).root.length).includes(':'))) {
    throw new Error('Choose a file name ending in ' + extension + '.')
  }
  const previous = await existingFile(filePath)
  if (source) {
    // A junction, symlink or Windows short path can also lead back to the scan.
    const original = previous && await stat(source, { bigint: true })
    if (!path.relative(source, filePath) ||
        (original && previous && original.dev === previous.dev && original.ino === previous.ino)) {
      throw new Error('Choose a different name to keep the original PDF unchanged.')
    }
  }
  const temp = path.join(path.dirname(filePath), '.markup-' + randomUUID() + '.tmp')
  const handle = await open(temp, 'wx', 0o600)
  try {
    try {
      await handle.writeFile(content)
      await handle.sync()
    } finally {
      await handle.close()
    }
    const current = await existingFile(filePath)
    if (previous?.dev !== current?.dev || previous?.ino !== current?.ino || previous?.mtimeNs !== current?.mtimeNs) {
      throw new Error('The file changed while exporting. Choose another name or try again.')
    }
    await rename(temp, filePath)
  } catch (error) {
    await unlink(temp).catch(() => {})
    throw error
  }
}
