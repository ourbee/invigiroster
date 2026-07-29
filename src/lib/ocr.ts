/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

// OCR fallback for scanned PDFs and photos. tesseract.js is ~3MB of wasm,
// so it is only loaded when a file actually has no text layer.
import { renderPdfPagesToCanvases } from './pdfText';

export async function ocrImageFile(file: File, onProgress?: (msg: string) => void): Promise<string[]> {
  const { default: Tesseract } = await import('tesseract.js');
  onProgress?.('Running OCR on image…');
  const res = await Tesseract.recognize(file, 'eng');
  return res.data.text.split('\n').map((l: string) => l.trim()).filter(Boolean);
}

export async function ocrPdf(data: ArrayBuffer, onProgress?: (msg: string) => void): Promise<string[]> {
  const { default: Tesseract } = await import('tesseract.js');
  const canvases = await renderPdfPagesToCanvases(data, 2);
  const lines: string[] = [];
  for (let i = 0; i < canvases.length; i++) {
    onProgress?.(`OCR page ${i + 1} of ${canvases.length}…`);
    const res = await Tesseract.recognize(canvases[i], 'eng');
    lines.push(...res.data.text.split('\n').map((l: string) => l.trim()).filter(Boolean));
  }
  return lines;
}
