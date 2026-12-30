/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { parseSubjects } from './subjects';
import JSZip from 'jszip';
import type { DateKey, RoomGroup, SessionName } from '../types';
import { uid } from './normalize';
import { extractPdfText } from './pdfText';

// One room sheet from any HallMap export (Word / PDF / per-room ZIP / JSON).
export interface HallMapRoom {
  date: DateKey; // dd/mm/yyyy
  session: SessionName | '';
  roomNo: string;
  subjects: string[]; // "MPLS (18)" display strings
  strength: number;
}

export interface HallMapParseResult {
  rooms: HallMapRoom[];
  warnings: string[];
}

function parseDate(s: string): DateKey {
  const m = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  return m ? `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}` : '';
}

function parseSession(s: string): SessionName | '' {
  const l = s.toLowerCase();
  if (l.includes('morning')) return 'Morning';
  if (l.includes('afternoon')) return 'Afternoon';
  if (l.includes('evening')) return 'Evening';
  return '';
}

interface LabelledSheet {
  [label: string]: string;
}

function sheetsToRooms(sheets: LabelledSheet[], warnings: string[]): HallMapRoom[] {
  const rooms: HallMapRoom[] = [];
  for (const s of sheets) {
    const get = (re: RegExp) => {
      const k = Object.keys(s).find((key) => re.test(key));
      return k ? s[k] : '';
    };
    const roomNo = get(/^room\s*no/i);
    const subjectsRaw = get(/subject/i);
    const totalRaw = get(/total\s*(number|no)/i);
    const date = parseDate(get(/date/i));
    const session = parseSession(get(/^time$/i) || get(/time/i));
    const subjects = parseSubjects(subjectsRaw);
    const strength = parseInt(totalRaw.match(/\d+/)?.[0] ?? '', 10);
    if (!roomNo && !subjects.length) continue;
    if (!Number.isFinite(strength)) {
      warnings.push(`Room ${roomNo || '?'}: could not read the student total — enter it manually.`);
    }
    rooms.push({
      date,
      session,
      roomNo,
      subjects,
      strength: Number.isFinite(strength)
        ? strength
        : subjects.reduce((n, x) => n + (parseInt(x.match(/\((\d+)\)/)?.[1] ?? '0', 10) || 0), 0),
    });
  }
  return rooms;
}

// --- DOCX: each room sheet is one <w:tbl> of label/value rows ---
async function parseDocx(data: ArrayBuffer): Promise<LabelledSheet[]> {
  const zip = await JSZip.loadAsync(data);
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) throw new Error('Not a valid Word file.');
  const dom = new DOMParser().parseFromString(docXml, 'application/xml');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const cellText = (el: Element) =>
    [...el.getElementsByTagNameNS(W, 't')].map((t) => t.textContent ?? '').join('').replace(/\s+/g, ' ').trim();

  const sheets: LabelledSheet[] = [];
  for (const tbl of [...dom.getElementsByTagNameNS(W, 'tbl')]) {
    const sheet: LabelledSheet = {};
    for (const tr of [...tbl.getElementsByTagNameNS(W, 'tr')]) {
      const cells = [...tr.children].filter((c) => c.localName === 'tc');
      if (cells.length >= 2) {
        const label = cellText(cells[0]);
        if (label) sheet[label] = cellText(cells[1]);
      }
    }
    if (Object.keys(sheet).length) sheets.push(sheet);
  }
  return sheets;
}

// --- PDF: labels and values land on the same reconstructed line ---
const SUBJECTS = 'Subject(s) & Code(s)';
const PDF_LABELS: [RegExp, string][] = [
  [/^Date\s*&\s*Day\b/i, 'Date & Day'],
  [/^Time\b/i, 'Time'],
  [/^Room\s*No\.?/i, 'Room No.'],
  [/^Subject\(s\)\s*&\s*Code\(s\)/i, SUBJECTS],
  [/^Total\s*Number\s*of\s*Students/i, 'Total Number of Students'],
];

async function parsePdf(data: ArrayBuffer): Promise<LabelledSheet[]> {
  const pages = await extractPdfText(data);
  const sheets: LabelledSheet[] = [];
  let cur: LabelledSheet = {};
  let inSubjects = false; // a long list of subjects runs on to more lines
  for (const page of pages) {
    for (const line of page.lines) {
      if (inSubjects && parseSubjects(line).length) cur[SUBJECTS] += ` ${line}`;
      else inSubjects = false;
      for (const [re, label] of PDF_LABELS) {
        const m = line.match(re);
        if (m) {
          // A new "Date & Day" (or a repeated Room No.) starts a new sheet
          if (label in cur && (label === 'Date & Day' || label === 'Room No.')) {
            if (Object.keys(cur).length > 1) sheets.push(cur);
            cur = {};
          }
          cur[label] = line.slice(m[0].length).replace(/^[:\s]+/, '').trim();
          inSubjects = label === SUBJECTS;
          break;
        }
      }
    }
  }
  if (Object.keys(cur).length > 1) sheets.push(cur);
  return sheets;
}

// --- Optional JSON (if HallMap gains a JSON export later) ---
interface HallMapJson {
  date?: string;
  session?: string;
  rooms?: { room?: string; roomNo?: string; strength?: number; total?: number; subjects?: unknown[] }[];
}

function parseJson(text: string): HallMapRoom[] {
  const j = JSON.parse(text) as HallMapJson;
  if (!Array.isArray(j.rooms)) throw new Error('JSON has no "rooms" array.');
  return j.rooms.map((r) => ({
    date: parseDate(j.date ?? ''),
    session: parseSession(j.session ?? ''),
    roomNo: String(r.roomNo ?? r.room ?? ''),
    subjects: (r.subjects ?? []).map((s) => String(typeof s === 'object' && s !== null ? `${(s as { code?: string }).code} (${(s as { count?: number }).count})` : s)),
    strength: Number(r.strength ?? r.total ?? 0),
  }));
}

export async function parseHallMapFile(file: File): Promise<HallMapParseResult> {
  const warnings: string[] = [];
  const name = file.name.toLowerCase();
  const buf = await file.arrayBuffer();

  if (name.endsWith('.json')) {
    return { rooms: parseJson(new TextDecoder().decode(buf)), warnings };
  }
  if (name.endsWith('.docx')) {
    return { rooms: sheetsToRooms(await parseDocx(buf), warnings), warnings };
  }
  if (name.endsWith('.pdf')) {
    return { rooms: sheetsToRooms(await parsePdf(buf), warnings), warnings };
  }
  if (name.endsWith('.zip')) {
    const zip = await JSZip.loadAsync(buf);
    const rooms: HallMapRoom[] = [];
    // Prefer the DOCX copies inside the per-room zip; fall back to PDFs.
    const docxFiles = Object.values(zip.files).filter((f) => !f.dir && f.name.toLowerCase().endsWith('.docx'));
    const pdfFiles = Object.values(zip.files).filter((f) => !f.dir && f.name.toLowerCase().endsWith('.pdf'));
    const targets = docxFiles.length ? docxFiles : pdfFiles;
    if (!targets.length) throw new Error('ZIP contains no .docx or .pdf room sheets.');
    for (const f of targets) {
      const inner = await f.async('arraybuffer');
      const sheets = f.name.toLowerCase().endsWith('.docx') ? await parseDocx(inner) : await parsePdf(inner);
      rooms.push(...sheetsToRooms(sheets, warnings));
    }
    return { rooms, warnings };
  }
  throw new Error('Unsupported HallMap file. Use its Word, PDF, per-room ZIP, or JSON export.');
}

export function roomsToGroups(rooms: HallMapRoom[]): RoomGroup[] {
  return rooms.map((r) => ({ id: uid('r'), roomNo: r.roomNo, strength: r.strength, subjects: r.subjects }));
}
