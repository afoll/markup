import path from 'node:path'

export function isPdf(file: unknown): file is string {
  return typeof file === 'string' && path.isAbsolute(file) && path.extname(file).toLowerCase() === '.pdf'
}

// Allow a filename such as -notes.pdf without opening paths supplied as
// Electron switch values. Use -- before names that resemble long options.
export function pdfArguments(args: string[]) {
  const separator = args.indexOf('--')
  return args
    .filter((arg, i) => (separator >= 0 && i > separator) ||
      !arg.startsWith('-') || (!arg.startsWith('--') && !arg.includes('=')))
    .map(arg => path.resolve(arg))
    .filter(isPdf)
}
