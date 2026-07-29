/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import * as XLSX from 'xlsx';
import JSZip from 'jszip';

// Every people-list upload (availability form, master faculty list) is reduced
// to plain string grids first, so .xlsx/.csv/.docx/.pdf all feed one parser.

export function gridsFromWorkbook(data: ArrayBuffer): string[][][] {
  const wb = XLSX.read(data, { type: 'array', cellDates: false });
  const grids: string[][][] = [];
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '', raw: false });
    const grid = rows.map((r) => r.map((c) => String(c ?? '').trim()));
    if (grid.some((r) => r.some((c) => c))) grids.push(grid);
  }
  return grids;
}

// Each <w:tbl> in the Word file becomes one grid of cell texts.
async function gridsFromDocx(data: ArrayBuffer): Promise<string[][][]> {
  const zip = await JSZip.loadAsync(data);
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) throw new Error('Not a valid Word (.docx) file.');
  const dom = new DOMParser().parseFromString(docXml, 'application/xml');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const cellText = (el: Element) =>
    [...el.getElementsByTagNameNS(W, 't')].map((t) => t.textContent ?? '').join('').replace(/\s+/g, ' ').trim();

  const grids: string[][][] = [];
  for (const tbl of [...dom.getElementsByTagNameNS(W, 'tbl')]) {
    const grid: string[][] = [];
    for (const tr of [...tbl.getElementsByTagNameNS(W, 'tr')]) {
      const cells = [...tr.children].filter((c) => c.localName === 'tc');
      if (cells.length) grid.push(cells.map(cellText));
    }
    if (grid.length) grids.push(grid);
  }
  if (!grids.length) throw new Error('No tables found in the Word file — put the data in a table.');
  return grids;
}

export async function extractGridsFromFile(file: File): Promise<string[][][]> {
  const name = file.name.toLowerCase();
  const buf = await file.arrayBuffer();
  if (name.endsWith('.docx')) return gridsFromDocx(buf);
  if (name.endsWith('.pdf')) {
    // Lazy so the pdf.js worker (Vite-specific import) never loads in Node
    // (smoke test) or before a PDF is actually dropped.
    const { extractPdfGrids } = await import('./pdfText');
    return extractPdfGrids(buf);
  }
  if (/\.(xlsx|xls|csv|tsv)$/.test(name)) return gridsFromWorkbook(buf);
  throw new Error('Unsupported file type. Use .xlsx, .csv, .pdf or .docx.');
}
