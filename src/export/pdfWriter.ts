/** A minimal PDF: one JPEG picture per page. */
export interface PdfImagePage {
  readonly jpeg: Uint8Array;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  /** page size in points */
  readonly width: number;
  readonly height: number;
}

const ascii = (s: string) => new TextEncoder().encode(s);
const num = (n: number) => String(Math.round(n * 100) / 100);

export function buildPdf(pages: readonly PdfImagePage[]): Uint8Array<ArrayBuffer> {
  if (pages.length === 0) throw new Error('Нет страниц для экспорта');
  // objects: 1 catalog, 2 page tree, then page / content / image for every page
  const pageObject = (i: number) => 3 + i * 3;
  const objects: Uint8Array[][] = [
    [ascii('<< /Type /Catalog /Pages 2 0 R >>')],
    [ascii(`<< /Type /Pages /Kids [${pages.map((_, i) => `${pageObject(i)} 0 R`).join(' ')}] /Count ${pages.length} >>`)],
  ];
  pages.forEach((p, i) => {
    const n = pageObject(i);
    const draw = `q ${num(p.width)} 0 0 ${num(p.height)} 0 0 cm /Im Do Q`;
    objects.push(
      [ascii(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(p.width)} ${num(p.height)}] /Contents ${n + 1} 0 R /Resources << /XObject << /Im ${n + 2} 0 R >> >> >>`)],
      [ascii(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`)],
      [
        ascii(`<< /Type /XObject /Subtype /Image /Width ${p.pixelWidth} /Height ${p.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`),
        p.jpeg,
        ascii('\nendstream'),
      ],
    );
  });

  const chunks: Uint8Array[] = [ascii('%PDF-1.4\n')];
  let length = chunks[0]!.length;
  const add = (c: Uint8Array) => {
    chunks.push(c);
    length += c.length;
  };
  const offsets = objects.map((body, i) => {
    const at = length;
    add(ascii(`${i + 1} 0 obj\n`));
    body.forEach(add);
    add(ascii('\nendobj\n'));
    return at;
  });
  const xref = length;
  const entries = offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  add(ascii(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}`));
  add(ascii(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
