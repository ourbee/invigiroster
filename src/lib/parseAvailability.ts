import * as XLSX from 'xlsx';
import type { Availability, DateKey, Teacher } from '../types';
import { autoInitials, cleanName, normKey, uid } from './normalize';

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
  if (['no', 'not available', 'unavailable', 'n', 'false', '0'].includes(s)) return 'no';
  return 'yes'; // any other marking in the cell was an attempt to tick it
}

// Google Form export: one sheet, header row with Timestamp / Email / Name /
// per-date columns. Also accepts a hand-made Name × dates grid (no timestamp).
export function parseAvailabilityWorkbook(data: ArrayBuffer, fileName: string): AvailabilityParseResult {
  const wb = XLSX.read(data, { type: 'array', cellDates: true });
  const warnings: string[] = [];

  // Pick the sheet that looks most like a response table: most date columns.
  let best: { rows: Record<string, unknown>[]; headers: string[]; score: number } | null = null;
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
    if (rows.length === 0) continue;
    const headers = Object.keys(rows[0]);
    const score = headers.filter((h) => dateFromHeader(h)).length;
    if (!best || score > best.score) best = { rows, headers, score };
  }
  if (!best || best.score === 0) {
    throw new Error('No date columns found. Expected headers like "[05/09/2024 (Thursday)]".');
  }

  const dateCols = best.headers.filter((h) => dateFromHeader(h));
  const dates = dateCols.map((h) => dateFromHeader(h)!) as DateKey[];
  const nameCol =
    best.headers.find((h) => /name/i.test(h) && !/email/i.test(h)) ??
    best.headers.find((h) => !dateFromHeader(h) && !/timestamp|email/i.test(h));
  if (!nameCol) throw new Error('No name column found in the response sheet.');
  const tsCol = best.headers.find((h) => /timestamp/i.test(h));

  // Dedupe: keep the LATEST submission per normalized name.
  const byKey = new Map<string, { teacher: Teacher; ts: number }>();
  let dropped = 0;
  for (const row of best.rows) {
    const rawName = String(row[nameCol] ?? '').trim();
    if (!rawName) continue;
    const key = normKey(rawName);
    if (!key) continue;
    const ts = tsCol ? new Date(String(row[tsCol])).getTime() || 0 : 0;
    const availability: Record<DateKey, Availability> = {};
    dateCols.forEach((h, i) => {
      availability[dates[i]] = cellToAvailability(row[h]);
    });
    const teacher: Teacher = {
      id: uid('t'),
      name: cleanName(rawName),
      normKey: key,
      initials: autoInitials(rawName),
      dept: '',
      offDay: '',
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

  // Disambiguate colliding initials with a numeric suffix until depts are known.
  const seen = new Map<string, Teacher[]>();
  for (const t of teachers) {
    const list = seen.get(t.initials) ?? [];
    list.push(t);
    seen.set(t.initials, list);
  }
  for (const [ini, list] of seen) {
    if (list.length > 1) {
      warnings.push(`Initials "${ini}" collide for: ${list.map((t) => t.name).join(', ')} — set departments to tell them apart in the roster.`);
    }
  }

  return { teachers, dates, warnings };
}

// Optional master list: Name | Initials | Department | Off day (any order,
// matched by header keywords). Merged into form respondents by normalized name.
export interface MasterRow {
  name: string;
  initials: string;
  dept: string;
  offDay: string;
}

export function parseMasterWorkbook(data: ArrayBuffer): MasterRow[] {
  const wb = XLSX.read(data, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
  if (rows.length === 0) return [];
  const headers = Object.keys(rows[0]);
  const find = (re: RegExp) => headers.find((h) => re.test(h));
  const nameCol = find(/name/i);
  if (!nameCol) throw new Error('Master list needs a Name column.');
  const iniCol = find(/initial|short/i);
  const deptCol = find(/dep(t|artment)|subject/i);
  const offCol = find(/off/i);
  return rows
    .map((r) => ({
      name: cleanName(String(r[nameCol] ?? '')),
      initials: String(iniCol ? r[iniCol] : '').trim(),
      dept: String(deptCol ? r[deptCol] : '').trim(),
      offDay: String(offCol ? r[offCol] : '').trim(),
    }))
    .filter((r) => r.name);
}
