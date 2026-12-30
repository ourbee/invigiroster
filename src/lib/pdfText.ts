/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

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
  w: number;
}

async function pageItems(data: ArrayBuffer): Promise<Item[][]> {
  const doc = await pdfjs.getDocument({ data }).promise;
  const out: Item[][] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items: Item[] = [];
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      items.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: 'width' in it ? it.width : 0 });
    }
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    out.push(items);
  }
  return out;
}

function groupRows(items: Item[]): Item[][] {
  const rows: Item[][] = [];
  let curY = Infinity;
  let cur: Item[] = [];
  for (const it of items) {
    if (Math.abs(it.y - curY) > 4) {
      if (cur.length) rows.push(cur);
      cur = [];
      curY = it.y;
    }
    cur.push(it);
  }
  if (cur.length) rows.push(cur);
  // Text on one line can sit a little higher or lower than its neighbour.
  return rows.map((row) => row.sort((a, b) => a.x - b.x));
}

// pdf.js gives positioned fragments; regroup into lines by y coordinate so
// table rows survive extraction.
export async function extractPdfText(data: ArrayBuffer): Promise<PdfPageText[]> {
  const pages = await pageItems(data);
  return pages.map((items, i) => ({
    page: i + 1,
    lines: groupRows(items).map((row) => row.map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim()),
  }));
}

// Table-ish extraction: rows by y, cells split where the horizontal gap
// between fragments is clearly bigger than a word space. One grid per page.
// Used for availability forms / master lists supplied as PDF.
export async function extractPdfGrids(data: ArrayBuffer): Promise<string[][][]> {
  const pages = await pageItems(data);
  return pages.map((items) =>
    groupRows(items).map((row) => {
      const cells: string[] = [];
      let cell = '';
      let endX = -Infinity;
      for (const it of row) {
        if (cell && it.x - endX > 8) {
          cells.push(cell.replace(/\s+/g, ' ').trim());
          cell = '';
        }
        cell += (cell ? ' ' : '') + it.str;
        endX = it.x + it.w;
      }
      if (cell) cells.push(cell.replace(/\s+/g, ' ').trim());
      return cells;
    }),
  );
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
