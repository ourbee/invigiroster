/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import type { Availability, DateKey, MasterRow, Teacher } from '../types';
import { autoInitials, cleanName, levenshtein, normKey, normalizeWeekday, uid } from './normalize';
import { clashWarnings, samePerson } from './merge';
import { extractGridsFromFile, gridsFromWorkbook } from './tableExtract';

export interface AvailabilityParseResult {
  teachers: Teacher[];
  dates: DateKey[];
  warnings: string[];
}

// Column headers look like "[05/09/2024 (Thursday)]", "05-09-2024", "05.09.2024",
// "2024-09-05" or "5 Sept 2024".
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function dateFromHeader(h: string): DateKey | null {
  const s = String(h);
  let day = 0;
  let month = 0;
  let year = 0;
  let m;
  if ((m = s.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/))) [year, month, day] = [+m[1], +m[2], +m[3]];
  else if ((m = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/))) [day, month, year] = [+m[1], +m[2], +m[3]];
  else if ((m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*\.?[\s,-]+(\d{4})\b/i))) {
    [day, month, year] = [+m[1], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[3]];
  }
  const real = new Date(Date.UTC(year, month - 1, day));
  if (!m || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== day) return null;
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

export function cellToAvailability(v: unknown): Availability {
  const s = String(v ?? '').trim().toLowerCase().replace(/[.!]+$/, '').replace(/\s+/g, ' ');
  if (!s) return 'no'; // unticked grid checkbox = not available
  if (/^[✓✔√☑✅]/u.test(s) || /^(y|true|1|ok|tick|free|availability)$/.test(s)) return 'yes';
  if (/^[✗✘❌☒—–-]/u.test(s) || /^(n|x|false|0|na|n\/a|nil|busy|absent)$/.test(s)) return 'no';
  // Free for one half only is neither a yes nor a no to a whole day.
  const morning = /morning|1st half|first half|forenoon/.test(s);
  const afternoon = /afternoon|2nd half|second half/.test(s);
  if (morning !== afternoon) return 'unknown';
  if (/\bnot (on|in|taking) .*leave|\bno leave/.test(s)) return 'unknown';
  if (/leave|\bcl\b|\b(ccl|el|ml|sl|hpl|lwp|od)\b|maternity|medical/.test(s)) return 'leave';
  if (/^no\b|\bnot\b|unavailable|\boff\b|\bp[\s.-]?day\b|preparat/.test(s)) return 'no';
  if (/^(yes|available)\b|both/.test(s) || (morning && afternoon)) return 'yes';
  return 'unknown'; // shown as "?" and reported, never guessed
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

const isName = (h: string) =>
  (/name/i.test(h) && !/user\s*name|e-?mail|initial|short/i.test(h)) || /^(teacher|faculty|invigilator|staff)s?$/i.test(h.trim());
// "Name of Department" is only the name column if nothing better is there.
function findName(headers: string[]): number {
  const best = headers.findIndex((h) => isName(h) && !/dep|subject|college|institut/i.test(h));
  return best >= 0 ? best : headers.findIndex(isName);
}
const isInitials = (h: string) => /initial|short\s*(name|form)/i.test(h);
const isOffDay = (h: string) => /\boff\b|off[\s-]?day|\bp[\s.-]*day\b|preparat\w+\s*day/i.test(h) && !/office/i.test(h);
const isDept = (h: string) => /dep(t|artment)|subject/i.test(h);
const isTimestamp = (h: string) => /timestamp/i.test(h);
const isNoise = (h: string) => /e-?mail|user\s*name|timestamp|^s[l.\s]*no|^sr|^#$/i.test(h);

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

  const nameIdx = findName(headers);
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
  const unread: string[] = [];
  const dataRows = best.grid.slice(best.headerIdx + 1);
  for (let rowIdx = 0; rowIdx < dataRows.length; rowIdx++) {
    const row = dataRows[rowIdx];
    const rawName = String(row[nCol] ?? '').trim();
    if (!rawName || dateFromHeader(rawName)) continue;
    const key = normKey(rawName);
    if (!key) continue;
    const ts = (tsIdx >= 0 ? parseTs(String(row[tsIdx] ?? '')) : null) ?? rowIdx;
    const availability: Record<DateKey, Availability> = {};
    for (const c of dateCols) {
      availability[c.date] = cellToAvailability(row[c.idx]);
      if (availability[c.date] === 'unknown') unread.push(`"${row[c.idx]}" (${cleanName(rawName)}, ${c.date.slice(0, 5)})`);
    }
    const offText = offIdx >= 0 ? String(row[offIdx] ?? '').trim() : '';
    const offProblem = offDayProblem(offText, cleanName(rawName));
    if (offProblem) warnings.push(offProblem);
    const ownInitials = iniIdx >= 0 ? String(row[iniIdx] ?? '').trim() : '';
    const teacher: Teacher = {
      id: uid('t'),
      name: cleanName(rawName),
      normKey: key,
      // No initials supplied anywhere ⇒ default expected initials from the name.
      initials: ownInitials || autoInitials(rawName),
      dept: deptIdx >= 0 ? String(row[deptIdx] ?? '').trim() : '',
      offDay: normalizeWeekday(offText),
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
  if (unread.length > 0) {
    warnings.push(
      `${unread.length} answer(s) could not be read as a yes or no, and show as "?" on the Invigilators step until you set them: ${unread.slice(0, 5).join(', ')}${unread.length > 5 ? '…' : ''}`,
    );
  }
  if (new Set(dates).size < dates.length) warnings.push('A date appears in more than one column; the last one was used.');

  return { teachers, dates: [...new Set(dates)], warnings };
}

// One weekly off day is kept per person, so say so when a cell holds more.
function offDayProblem(text: string, name: string): string {
  const days = new Set((text.toLowerCase().match(/\b(sun|mon|tue|wed|thu|fri|sat)/g) ?? []));
  if (days.size > 1) return `${name}: P-Day "${text}" names more than one day; only ${normalizeWeekday(text)} was kept.`;
  if (text && days.size === 0 && !/^(-|—|–|nil|none|no|na|n\/a)$/i.test(text)) return `${name}: P-Day "${text}" was not recognised.`;
  return '';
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
  const nCol = findName(headers);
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

// Everyone on the master list who has no row among the invigilators.
export function notOnList(teachers: Teacher[], rows: MasterRow[]): MasterRow[] {
  return rows.filter((r) => !teachers.some((t) => samePerson(t, normKey(r.name))));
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
    const t = out.find((x) => samePerson(x, key));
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
      `Did not fill the availability form (add them on the Invigilators step if they should get duties): ${missing.join(', ')}`,
    );
  }
  warnings.push(...clashWarnings(out));
  return { teachers: out, matched, warnings };
}
