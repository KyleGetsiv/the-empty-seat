// lib/scrapers/pdf-text.ts
// The text of a PDF as positioned pieces: what each piece says and where it
// sits on its page. A table in a PDF is not stored as a table, only as text
// at coordinates, so a parser needs the coordinates to tell which number
// belongs to which name. Used by the Texas DMV reader (plans/lane-36).
//
// pdfjs-dist is Mozilla's PDF reader. It is a development dependency: only
// scheduled jobs import this file, never the site.

export interface PdfTextItem {
  page: number;
  // Points from the page's left edge and from its BOTTOM edge (PDF space:
  // y grows upward, so a higher line has a larger y).
  x: number;
  y: number;
  text: string;
}

export async function pdfTextItems(bytes: Uint8Array): Promise<PdfTextItem[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // A copy: the reader takes ownership of the buffer it is given.
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, disableFontFace: true, verbosity: 0 });
  const doc = await task.promise;
  const out: PdfTextItem[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if (!("str" in item)) continue;
        const text = item.str.replace(/\s+/g, " ").trim();
        if (text === "") continue;
        out.push({ page: n, x: item.transform[4], y: item.transform[5], text });
      }
    }
  } finally {
    await task.destroy();
  }
  return out;
}
