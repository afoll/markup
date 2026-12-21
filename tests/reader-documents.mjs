import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

// Leave out creation timestamps so regenerating a fixture preserves its identity.
const create = () => PDFDocument.create({ updateMetadata: false })

export async function makeFieldGuide() {
  const pdf = await create()
  const heading = await pdf.embedFont(StandardFonts.TimesRomanBold)
  const green = rgb(0.1, 0.32, 0.24)
  const crops = ['Spinach', 'Carrots', 'Radishes', 'Parsley', 'Kale', 'Peas', 'Chard', 'Lettuce']
  const seasons = [
    ['Spring', 'Clear the seedbed and label the first rows.'],
    ['Summer', 'Shade the seedbed during the warmest hours.'],
    ['Autumn', 'Collect fallen leaves and cover the seedbed.'],
    ['Winter', 'Draw a fresh map and check the seed supply.'],
  ]
  // A search for "bed" finds 32 whole words and three instances inside "seedbed".
  for (const [i, [season, note]] of seasons.entries()) {
    const page = pdf.addPage([510, 720])
    page.drawText(season + ' in the glasshouse', { x: 48, y: 635, size: 30, font: heading, color: green })
    page.drawText(note, { x: 48, y: 594, size: 15 })
    for (let row = 0; row < crops.length; row++) {
      const y = 519 - row * 53
      page.drawLine({ start: { x: 48, y: y + 31 }, end: { x: 462, y: y + 31 }, color: green, opacity: 0.3 })
      page.drawText('Bed 0' + (row + 1), { x: 48, y, size: 14, color: green })
      page.drawText(crops[(row + 2 * i) % crops.length], { x: 180, y, size: 16 })
    }
    page.drawText('GROWING PLAN    /    0' + (i + 1), { x: 48, y: 50, size: 10, color: green })
  }
  return pdf.save()
}

export async function makeHandout() {
  const pdf = await create()
  const page = pdf.addPage([440, 560])
  page.drawText('Mapping the orchard', { x: 48, y: 480, size: 26 })
  // The search query spans both a hyphenated word and a line break.
  page.drawText('On a map of the orchard, mark where the morn-\ning sunlight first reaches the trees.', {
    x: 48, y: 432, size: 15, lineHeight: 23,
  })
  return pdf.save()
}

export async function makeScan() {
  const draft = await create()
  const notes = [
    ['Planting a garden', 'Start with a small patch of open ground.'],
    ['Keeping a journal', 'Write down the date of the first flowers.'],
    ['Saving seeds', 'Store dry seeds in paper envelopes.'],
  ]
  for (const [title, body] of notes) {
    const page = draft.addPage([420, 550])
    page.drawText(title, { x: 50, y: 460, size: 26 })
    page.drawText(body, { x: 50, y: 415, size: 16 })
  }

  // Rasterize in memory with the same bundled fonts on each platform. Only
  // images enter the final document, so searching it requires real OCR.
  const task = getDocument({
    data: await draft.save(), standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/', useSystemFonts: false,
  })
  try {
    const source = await task.promise
    const scan = await create()
    for (let n = 1; n <= source.numPages; n++) {
      const page = await source.getPage(n)
      const viewport = page.getViewport({ scale: 3 })
      const surface = source.canvasFactory.create(viewport.width, viewport.height)
      try {
        await page.render({ canvas: surface.canvas, viewport }).promise
        const image = await scan.embedPng(surface.canvas.toBuffer('image/png'))
        const { width, height } = image.scale(1 / viewport.scale)
        scan.addPage([width, height]).drawImage(image, { width, height })
      } finally {
        source.canvasFactory.destroy(surface)
      }
    }
    return await scan.save()
  } finally {
    await task.destroy()
  }
}
