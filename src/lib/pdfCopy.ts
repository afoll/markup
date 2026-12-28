import { EncryptedPDFError, PDFDict, PDFDocument, PDFName } from 'pdf-lib'
import type { PdfAnnotations } from './annotationGeometry'
import { addAnnotations } from './annotatedPdf.ts'
import { addRecognizedText, type OcrLayers } from './searchablePdf.ts'

interface CopyOptions {
  annotations?: PdfAnnotations
  ocr?: { layers: OcrLayers, fontBytes: Uint8Array }
}

function isSignature(value: unknown) {
  return value instanceof PDFDict && value.has(PDFName.of('ByteRange')) && value.has(PDFName.Contents)
}

// Both export paths rewrite the PDF once, retaining the original pages and
// existing annotations. Neither changes the file open in the reader.
export async function createPdfCopy(source: Uint8Array, { annotations, ocr }: CopyOptions) {
  if (!annotations && !ocr) throw Error('Choose annotations or recognize text before saving a copy.')
  const pdf = await PDFDocument.load(source, { updateMetadata: false }).catch(error => {
    // The CommonJS distribution of pdf-lib can drop its custom error prototype.
    if (error instanceof EncryptedPDFError || error?.message === new EncryptedPDFError().message) {
      throw Error('PDF export is unavailable for encrypted files.')
    }
    throw Error('Markup could not read this PDF for export. The original is unchanged.')
  })
  for (const [, object] of pdf.context.enumerateIndirectObjects()) {
    if (isSignature(object) || (object instanceof PDFDict && isSignature(object.get(PDFName.of('V'))))) {
      throw Error('Saving a copy would invalidate a digital signature. Use an unsigned copy.')
    }
  }
  if (ocr) await addRecognizedText(pdf, ocr.layers, ocr.fontBytes)
  if (annotations) addAnnotations(pdf, annotations)
  return pdf.save({ updateFieldAppearances: false })
}
