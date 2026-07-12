import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface PdfPageText {
  page: number;
  // Lines reconstructed from positioned text items, top-to-bottom
  lines: string[];
}

interface Item {
  str: string;
  x: number;
  y: number;
}

// pdf.js gives positioned fragments; regroup into lines by y coordinate so
// table rows survive extraction.
export async function extractPdfText(data: ArrayBuffer): Promise<PdfPageText[]> {
  const doc = await pdfjs.getDocument({ data }).promise;
  const out: PdfPageText[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items: Item[] = [];
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      items.push({ str: it.str, x: it.transform[4], y: it.transform[5] });
    }
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines: string[] = [];
    let curY = Infinity;
    let cur: Item[] = [];
    const flush = () => {
      if (cur.length) lines.push(cur.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim());
      cur = [];
    };
    for (const it of items) {
      if (Math.abs(it.y - curY) > 4) {
        flush();
        curY = it.y;
      }
      cur.push(it);
    }
    flush();
    out.push({ page: p, lines });
  }
  return out;
}

if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__extractPdfText = extractPdfText;
}

export async function renderPdfPagesToCanvases(data: ArrayBuffer, scale = 2): Promise<HTMLCanvasElement[]> {
  const doc = await pdfjs.getDocument({ data }).promise;
  const canvases: HTMLCanvasElement[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
    canvases.push(canvas);
  }
  return canvases;
}
