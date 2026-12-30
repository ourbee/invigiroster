/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import * as XLSX from 'xlsx';
import JSZip from 'jszip';

// Every people-list upload (availability form, master faculty list) is reduced
// to plain string grids first, so .xlsx/.csv/.docx/.pdf all feed one parser.

// A real workbook starts with one of these signatures; a CSV is plain text.
const isWorkbook = (b: Uint8Array) => (b[0] === 0x50 && b[1] === 0x4b) || (b[0] === 0xd0 && b[1] === 0xcf);

// Excel shows a date cell in whatever style the sheet uses, often month first.
// Read the date itself and write it the one way the app reads dates.
function writeDatesPlainly(ws: XLSX.WorkSheet, date1904: boolean): void {
  for (const key of Object.keys(ws)) {
    const cell = ws[key] as XLSX.CellObject;
    if (key[0] === '!' || cell.t !== 'n') continue;
    // A date format uses d, m or y outside quoted text and [colour] tags.
    if (!/[dmy]/i.test(String(cell.z ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''))) continue;
    const days = (cell.v as number) + (date1904 ? 1462 : 0);
    if (days < 18264) continue; // before 1950: a time of day, or not a date
    const d = new Date(Math.round((days - 25569) * 86400) * 1000);
    const two = (n: number) => String(n).padStart(2, '0');
    const time = [d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()];
    cell.w = `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}${time.some(Boolean) ? ` ${time.map(two).join(':')}` : ''}`;
  }
}

export function gridsFromWorkbook(data: ArrayBuffer): string[][][] {
  const bytes = new Uint8Array(data);
  const text = isWorkbook(bytes) ? '' : new TextDecoder().decode(bytes).replace(/^\uFEFF/, '');
  // CSV cells stay as typed: 05/09/2026 must not be taken for the 9th of May.
  const wb =
    text && !text.trimStart().startsWith('<')
      ? XLSX.read(text, { type: 'string', raw: true })
      : XLSX.read(data, { type: 'array', cellNF: true });
  const grids: string[][][] = [];
  for (const name of wb.SheetNames) {
    writeDatesPlainly(wb.Sheets[name], Boolean(wb.Workbook?.WBProps?.date1904));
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
