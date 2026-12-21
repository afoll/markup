// Everything is ASCII, so string lengths are also byte offsets for the xref.
export function makePDF(count) {
  if (!Number.isSafeInteger(count) || count < 1) throw new RangeError('Expected a positive page count')

  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  function object(body) {
    const id = offsets.length
    offsets.push(pdf.length)
    pdf += `${id} 0 obj\n${body}\nendobj\n`
  }

  object('<< /Type /Catalog /Pages 2 0 R >>')
  const kids = Array.from({ length: count }, (_, i) => (4 + 2 * i) + ' 0 R')
  object('<< /Type /Pages /Count ' + count + ' /Kids [' + kids.join(' ') + ']' +
    ' /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> >>')
  object('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')

  for (let page = 1; page <= count; page++) {
    const contentId = offsets.length + 1
    object('<< /Type /Page /Parent 2 0 R /Contents ' + contentId + ' 0 R >>')
    let stream = 'BT /F1 18 Tf 72 720 Td (Sample page ' + page + ') Tj\n'
    if (page === count) stream += '0 -600 Td (Last passage) Tj\n'
    stream += 'ET\n'
    object('<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream')
  }

  const xref = pdf.length
  pdf += 'xref\n0 ' + offsets.length + '\n0000000000 65535 f \n'
  for (const offset of offsets.slice(1)) pdf += String(offset).padStart(10, '0') + ' 00000 n \n'
  pdf += 'trailer\n<< /Root 1 0 R /Size ' + offsets.length + ' >>\nstartxref\n' + xref + '\n%%EOF\n'
  return Buffer.from(pdf, 'ascii')
}
