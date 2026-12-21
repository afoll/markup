import fontkit from '@pdf-lib/fontkit'
import {
  PDFArray, PDFDict, PDFDocument, PDFName, EncryptedPDFError, TextRenderingMode,
  beginText, endText, popGraphicsState, pushGraphicsState, setFontAndSize,
  setTextMatrix, setTextRenderingMode, showText,
} from 'pdf-lib'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'

export type OcrLayers = Map<number, TextItem[]>

// Add a text stream to the original pages without re-rendering the scan,
// re-encoding its images or turning pages with native text into pictures.
export async function createSearchablePdf(source: Uint8Array, layers: OcrLayers, fontBytes: Uint8Array) {
  if (!layers.size) throw Error('Recognize some text before saving a searchable copy.')
  const pdf = await PDFDocument.load(source, { updateMetadata: false }).catch(error => {
    // The CommonJS distribution of pdf-lib can drop its custom error prototype.
    if (error instanceof EncryptedPDFError || error?.message === new EncryptedPDFError().message) {
      throw Error('Searchable PDF export is unavailable for encrypted files.')
    }
    throw Error('Markup could not read this PDF for export. The original is unchanged.')
  })
  for (const [, object] of pdf.context.enumerateIndirectObjects()) {
    if (object instanceof PDFDict && object.has(PDFName.of('ByteRange')) && object.has(PDFName.Contents)) {
      throw Error('Adding text would invalidate a digital signature. Use an unsigned copy.')
    }
  }
  pdf.registerFontkit(fontkit)
  const font = await pdf.embedFont(fontBytes)
  const verticalScale = font.sizeAtHeight(1)
  const pages = pdf.getPages()
  for (const [number, words] of layers) {
    const page = pages[number - 1]
    if (!page || !words.length) throw Error(`Missing recognized text for page ${number}.`)
    // Resources and content arrays can be inherited or shared by multiple
    // pages. Isolate them before pdf-lib adds the font and wraps the old CTM.
    const resources = page.node.Resources()?.clone()
    if (resources) {
      const fonts = resources.lookupMaybe(PDFName.Font, PDFDict)
      if (fonts) resources.set(PDFName.Font, fonts.clone())
      page.node.set(PDFName.Resources, resources)
    }
    const content = page.node.Contents()
    if (content instanceof PDFArray) page.node.set(PDFName.Contents, content.clone())
    const key = page.node.newFontDictionary('MarkupOCR', font.ref)
    page.pushOperators(pushGraphicsState(), beginText(), setFontAndSize(key, 1),
      setTextRenderingMode(TextRenderingMode.Invisible))
    for (const word of words) {
      // OCR already gives us the baseline and two unit vectors in unrotated
      // PDF coordinates. Fit each word independently, including trailing spaces.
      const [a, b, c, d, x, y] = word.transform
      const text = word.str.normalize('NFC')
      const horizontalScale = word.width / (Math.hypot(a, b) * font.widthOfTextAtSize(text, 1))
      if (!text.trim() || horizontalScale <= 0 || ![a, b, c, d, x, y, horizontalScale].every(Number.isFinite)) {
        throw Error(`Invalid recognized text on page ${number}. Clear recognized text and try again.`)
      }
      page.pushOperators(
        setTextMatrix(a * horizontalScale, b * horizontalScale, c * verticalScale, d * verticalScale, x, y),
        showText(font.encodeText(text)),
      )
    }
    page.pushOperators(endText(), popGraphicsState())
  }
  return pdf.save({ updateFieldAppearances: false })
}
