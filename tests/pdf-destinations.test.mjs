import assert from 'node:assert/strict'
import test from 'node:test'
import { degrees, PDFDocument, PDFName, PDFNumber, PDFString } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { pageLinks, pdfLinkTarget, resolvePdfDestination } from '../src/lib/pdfDestinations.ts'

async function example(t) {
  const doc = await PDFDocument.create()
  const first = doc.addPage([300, 500])
  first.setCropBox(20, 40, 200, 400)
  first.setRotation(degrees(90))
  first.node.set(PDFName.of('UserUnit'), PDFNumber.of(2))
  const second = doc.addPage([300, 500])
  second.setCropBox(10, 20, 240, 400)

  const chapter = PDFString.of('chapter-two')
  doc.catalog.set(PDFName.of('Names'), doc.context.obj({
    Dests: { Names: [chapter, [second.ref, 'XYZ', 30, 320, null]] },
  }))
  const link = props => doc.context.register(doc.context.obj({
    Type: 'Annot', Subtype: 'Link', Rect: [40, 60, 80, 100], ...props,
  }))
  const uri = url => ({ S: 'URI', URI: PDFString.of(url) })
  first.node.set(PDFName.of('Annots'), doc.context.obj([
    link({ A: { S: 'GoTo', D: chapter } }),
    link({ Dest: [first.ref, 'FitR', 40, 60, 80, 100], Contents: PDFString.of('See figure 1') }),
    link({ A: { S: 'Named', N: 'NextPage' } }),
    link({ A: uri('https://example.org/docs'), QuadPoints: [
      40, 100, 60, 100, 40, 90, 60, 90,
      50, 80, 80, 80, 50, 70, 80, 70,
    ] }),
    link({ A: uri('https://hidden.example'), F: 2 }),
    link({ A: uri('https://cropped.example'), Rect: [0, 0, 10, 10] }),
    link({ A: uri('file:///test.pdf') }),
    link({ A: { S: 'Launch', F: PDFString.of('local.exe') } }),
    link({ A: { S: 'JavaScript', JS: PDFString.of('app.launchURL("https://example.org/")') } }),
  ]))
  const task = getDocument({ data: await doc.save(), isEvalSupported: false })
  t.after(() => task.destroy())
  return task.promise
}

test('follow named and explicit GoTo destinations in cropped and rotated PDFs', async t => {
  const pdf = await example(t)
  const [named, explicit] = await pageLinks(await pdf.getPage(1))
  assert.deepEqual(named.target, { dest: 'chapter-two' })
  assert.deepEqual(await resolvePdfDestination(pdf, named.target.dest), { page: 2, fraction: 0.25 })
  assert.deepEqual(await resolvePdfDestination(pdf, explicit.target.dest), {
    page: 1, rect: { x: 40, y: 280, width: 80, height: 80 },
  })
  const resolve = (index, name, ...args) => resolvePdfDestination(pdf, [index, { name }, ...args])
  assert.deepEqual(await resolve(0, 'XYZ', 70, null, null), { page: 1, fraction: 0.25 })
  assert.deepEqual(await resolve(0, 'FitBV', 120), { page: 1, fraction: 0.5 })
  assert.deepEqual(await resolve(1, 'FitBH', 220), { page: 2, fraction: 0.5 })
  assert.deepEqual(await resolve(1, 'FitH', 500), { page: 2, fraction: 0 })
  assert.deepEqual(await resolve(0, 'Fit'), { page: 1, fraction: 0 })
  assert.deepEqual(await resolve(1, 'XYZ', 190, 120, 4), {
    page: 2, rect: { x: 180, y: 100, width: 0, height: 0 },
  })
  assert.equal(await resolvePdfDestination(pdf, 'missing'), null)
  assert.equal(await resolve(2, 'Fit'), null)
  assert.equal(await resolve(-1, 'Fit'), null)
  assert.equal(await resolve(0, 'XYZ', 40, NaN), null)
  assert.equal(await resolve(0, 'XYZ', 40), null)
  assert.equal(await resolve(0, 'FitH', 40, 60), null)
  assert.equal(await resolve(0, 'FitR', 40, 60, 40, 60), null)
  assert.equal(await resolve(0, 'Unknown'), null)
})

test('only visible, supported links are interactive, with separate hit areas for each line', async t => {
  const pdf = await example(t)
  const links = await pageLinks(await pdf.getPage(1))
  assert.equal(links.length, 4)
  assert.deepEqual(links[0].boxes, [{ left: 40, top: 40, width: 80, height: 80 }])
  assert.equal(links[1].label, 'See figure 1')
  assert.deepEqual(links[2].target, { action: 'NextPage' })
  assert.deepEqual(links[3].target, { url: 'https://example.org/docs' })
  assert.deepEqual(links[3].boxes, [
    { left: 100, top: 40, width: 20, height: 40 },
    { left: 60, top: 60, width: 20, height: 60 },
  ])
})

test('only navigation actions and web links can be followed', () => {
  for (const action of ['FirstPage', 'LastPage', 'NextPage', 'PrevPage', 'GoBack', 'GoForward']) {
    assert.deepEqual(pdfLinkTarget({ action }), { action })
  }
  for (const action of ['Print', 'Launch', 'constructor', 'JavaScript']) {
    assert.equal(pdfLinkTarget({ action }), null)
  }
  for (const url of ['javascript:alert(1)', 'file:///test.pdf', 'https://person@example.org/', 'data:,a']) {
    assert.equal(pdfLinkTarget({ url }), null)
  }
  assert.equal(pdfLinkTarget({ unsafeUrl: 'https://example.org/' }), null)
  assert.deepEqual(pdfLinkTarget({ url: 'https://example.org' }), { url: 'https://example.org/' })
})
