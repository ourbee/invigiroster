/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import type { Availability, DateKey, MasterRow, Teacher } from '../types';
import { autoInitials, cleanName, levenshtein, normKey, normalizeWeekday, uid } from './normalize';
import { extractGridsFromFile, gridsFromWorkbook } from './tableExtract';

export interface AvailabilityParseResult {
  teachers: Teacher[];
  dates: DateKey[];
  warnings: string[];
}

// Column headers look like "[05/09/2024 (Thursday)]" or "05/09/2024" or "05-09-2024".
function dateFromHeader(h: string): DateKey | null {
  const m = String(h).match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (!m) return null;
  return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`;
}

function cellToAvailability(v: unknown): Availability {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return 'no'; // unticked grid checkbox = not available
  if (['yes', 'availability', 'available', 'y', 'true', '1'].includes(s)) return 'yes';
  if (['no', 'not available', 'unavailable', 'n', 'false', '0', '-', '—', 'x'].includes(s)) return 'no';
  return 'yes'; // any other marking in the cell was an attempt to tick it
}

// Users bring their own layouts: extra columns are ignored, required ones are
// found by keyword. These matchers are shared by availability + master parsing.
// Google Form timestamps come through as "30/08/2024 14:23:11" (dd/mm first),
// which new Date() misreads — parse explicitly, fall back to sheet order.
function parseTs(s: string): number | null {
  const m = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})[\s,T]*(\d{1,2})?:?(\d{1,2})?:?(\d{1,2})?/);
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  const native = new Date(s).getTime();
  return Number.isNaN(native) ? null : native;
}

const isName = (h: string) => /name/i.test(h) && !/email|initial|short/i.test(h);
const isInitials = (h: string) => /initial|short\s*(name|form)/i.test(h);
const isOffDay = (h: string) => /\boff\b|off[\s-]?day/i.test(h) && !/office/i.test(h);
const isDept = (h: string) => /dep(t|artment)|subject/i.test(h);
const isTimestamp = (h: string) => /timestamp/i.test(h);
const isNoise = (h: string) => /email|timestamp|^s[l.\s]*no|^sr|^#$/i.test(h);

// The availability form may arrive as a Google Form export, the app's own
// template, or the college's home-grown sheet — pick the grid whose header row
// has the most date-looking columns.
export function parseAvailabilityGrids(grids: string[][][], fileName: string): AvailabilityParseResult {
  let best: { grid: string[][]; headerIdx: number; score: number } | null = null;
  for (const grid of grids) {
    for (let i = 0; i < Math.min(grid.length, 12); i++) {
      const score = grid[i].filter((h) => dateFromHeader(h)).length;
      if (score > 0 && (!best || score > best.score)) best = { grid, headerIdx: i, score };
    }
  }
  if (!best) {
    throw new Error(
      'No date columns found. Expected one column per exam date with headers like "[05/09/2024 (Thursday)]" — see the blank template on the Dashboard.',
    );
  }

  const warnings: string[] = [];
  const headers = best.grid[best.headerIdx];
  const dateCols: { idx: number; date: DateKey }[] = [];
  headers.forEach((h, idx) => {
    const d = dateFromHeader(h);
    if (d) dateCols.push({ idx, date: d });
  });
  const dates = dateCols.map((c) => c.date);

  const nameIdx = headers.findIndex(isName);
  const fallbackNameIdx = headers.findIndex((h, i) => !dateFromHeader(h) && !isNoise(h) && !isInitials(h) && !isOffDay(h) && !isDept(h) && (h || i === 0));
  const nCol = nameIdx >= 0 ? nameIdx : fallbackNameIdx;
  if (nCol < 0) throw new Error('No name column found in the response sheet.');
  const tsIdx = headers.findIndex(isTimestamp);
  const iniIdx = headers.findIndex(isInitials);
  const offIdx = headers.findIndex(isOffDay);
  const deptIdx = headers.findIndex(isDept);

  // Dedupe: keep the LATEST submission per normalized name.
  const byKey = new Map<string, { teacher: Teacher; ts: number }>();
  let dropped = 0;
  const dataRows = best.grid.slice(best.headerIdx + 1);
  for (let rowIdx = 0; rowIdx < dataRows.length; rowIdx++) {
    const row = dataRows[rowIdx];
    const rawName = String(row[nCol] ?? '').trim();
    if (!rawName || dateFromHeader(rawName)) continue;
    const key = normKey(rawName);
    if (!key) continue;
    const ts = (tsIdx >= 0 ? parseTs(String(row[tsIdx] ?? '')) : null) ?? rowIdx;
    const availability: Record<DateKey, Availability> = {};
    for (const c of dateCols) availability[c.date] = cellToAvailability(row[c.idx]);
    const ownInitials = iniIdx >= 0 ? String(row[iniIdx] ?? '').trim() : '';
    const teacher: Teacher = {
      id: uid('t'),
      name: cleanName(rawName),
      normKey: key,
      // No initials supplied anywhere ⇒ default expected initials from the name.
      initials: ownInitials || autoInitials(rawName),
      dept: deptIdx >= 0 ? String(row[deptIdx] ?? '').trim() : '',
      offDay: offIdx >= 0 ? normalizeWeekday(String(row[offIdx] ?? '')) : '',
      availability,
      source: 'form',
      duplicatesDropped: 0,
      excluded: false,
    };
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { teacher, ts });
    } else if (ts >= existing.ts) {
      teacher.duplicatesDropped = existing.teacher.duplicatesDropped + 1;
      byKey.set(key, { teacher, ts });
      dropped++;
    } else {
      existing.teacher.duplicatesDropped++;
      dropped++;
    }
  }

  const teachers = [...byKey.values()].map((v) => v.teacher);
  if (teachers.length === 0) throw new Error(`No usable rows found in ${fileName}.`);
  if (dropped > 0) {
    warnings.push(
      `${dropped} duplicate submission(s) resolved by keeping each person's latest response — verify on the grid below.`,
    );
  }
  warnings.push(...initialsCollisionWarnings(teachers));

  return { teachers, dates, warnings };
}

export function initialsCollisionWarnings(teachers: Teacher[]): string[] {
  const seen = new Map<string, Teacher[]>();
  for (const t of teachers) {
    const key = t.initials.trim().toUpperCase();
    if (!key) continue;
    seen.set(key, [...(seen.get(key) ?? []), t]);
  }
  const out: string[] = [];
  for (const [ini, list] of seen) {
    if (list.length > 1) {
      out.push(
        `Initials "${ini}" are shared by ${list.map((t) => t.name).join(', ')} — their rows are highlighted on the Invigilators step; edit the initials or set departments to tell them apart.`,
      );
    }
  }
  return out;
}

// Kept for the Node smoke test (xlsx path only).
export function parseAvailabilityWorkbook(data: ArrayBuffer, fileName: string): AvailabilityParseResult {
  return parseAvailabilityGrids(gridsFromWorkbook(data), fileName);
}

export async function parseAvailabilityFile(file: File): Promise<AvailabilityParseResult> {
  return parseAvailabilityGrids(await extractGridsFromFile(file), file.name);
}

// --- Master faculty list: Name | Initials | Department | Off day (any order,
// extra columns ignored, matched by header keywords) ---

function parseMasterGrids(grids: string[][][]): MasterRow[] {
  // Pick the grid+row that looks most like the master header.
  let best: { grid: string[][]; headerIdx: number; score: number } | null = null;
  for (const grid of grids) {
    for (let i = 0; i < Math.min(grid.length, 12); i++) {
      const h = grid[i];
      if (!h.some(isName)) continue;
      const score = 1 + (h.some(isInitials) ? 1 : 0) + (h.some(isOffDay) ? 1 : 0) + (h.some(isDept) ? 1 : 0);
      if (!best || score > best.score) best = { grid, headerIdx: i, score };
    }
  }
  if (!best) throw new Error('Master list needs a Name column (Initials / Department / Off day are optional).');

  const headers = best.grid[best.headerIdx];
  const nCol = headers.findIndex(isName);
  const iniIdx = headers.findIndex(isInitials);
  const deptIdx = headers.findIndex(isDept);
  const offIdx = headers.findIndex(isOffDay);
  return best.grid
    .slice(best.headerIdx + 1)
    .map((r) => ({
      name: cleanName(String(r[nCol] ?? '')),
      initials: iniIdx >= 0 ? String(r[iniIdx] ?? '').trim() : '',
      dept: deptIdx >= 0 ? String(r[deptIdx] ?? '').trim() : '',
      offDay: offIdx >= 0 ? normalizeWeekday(String(r[offIdx] ?? '')) : '',
    }))
    .filter((r) => r.name);
}

export function parseMasterWorkbook(data: ArrayBuffer): MasterRow[] {
  return parseMasterGrids(gridsFromWorkbook(data));
}

export async function parseMasterFile(file: File): Promise<MasterRow[]> {
  return parseMasterGrids(await extractGridsFromFile(file));
}

export interface MasterMergeResult {
  teachers: Teacher[];
  matched: number;
  warnings: string[];
}

// Merge the master list into form respondents by normalized name. The master
// sheet is authoritative for initials / department / off day when it has them.
// Unmatched names that are only a typo away are flagged, never auto-merged.
export function applyMasterToTeachers(teachers: Teacher[], rows: MasterRow[]): MasterMergeResult {
  const out = teachers.map((t) => ({ ...t }));
  const warnings: string[] = [];
  const missing: string[] = [];
  let matched = 0;
  for (const row of rows) {
    const key = normKey(row.name);
    const t = out.find((x) => x.normKey === key);
    if (t) {
      matched++;
      if (row.initials) t.initials = row.initials;
      if (row.dept) t.dept = row.dept;
      if (row.offDay) t.offDay = row.offDay;
    } else {
      // Spelling-mismatch hint: closest form name within 2 edits.
      let bestT: Teacher | null = null;
      let bestD = 3;
      for (const x of out) {
        const d = levenshtein(key, x.normKey);
        if (d < bestD) {
          bestD = d;
          bestT = x;
        }
      }
      if (bestT && bestD > 0) {
        warnings.push(
          `Possible spelling mismatch: "${row.name}" (master list) vs "${bestT.name}" (availability form) — they were treated as different people. Fix the spelling in one file and re-upload, or edit the name on the Invigilators step.`,
        );
      } else {
        missing.push(row.name);
      }
    }
  }
  if (missing.length) {
    warnings.push(
      `Did not fill the availability form (add them manually on the Invigilators step if they should get duties): ${missing.join(', ')}`,
    );
  }
  warnings.push(...initialsCollisionWarnings(out));
  return { teachers: out, matched, warnings };
}
