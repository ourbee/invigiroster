/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

// Name hygiene for messy Google Form data: trailing spaces, ALL CAPS,
// "Dr." prefixes, double spaces — all map to one dedupe key.

// Only a whole word at the start is a title: the "Mr" of "Mrinal" is not.
const TITLES = /^(?:(?:dr|prof|professor|mr|mrs|ms|smt|shri|sri)(?:\.\s*|\s+))+/i;

export function normKey(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(TITLES, '')
    .replace(/[^a-z\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const capitalise = (s: string) => s.replace(/\p{L}+/gu, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());

// "DR.SHEFALI RAO" and "Dr. SHEFALI RAO" → "Dr. Shefali Rao"
export function cleanName(name: string): string {
  const t = name.replace(/\s+/g, ' ').trim();
  const title = t.match(TITLES)?.[0] ?? '';
  const rest = t.slice(title.length);
  const shouting = rest.length > 3 && rest === rest.toUpperCase();
  const tidyTitle = capitalise(title).replace(/\./g, '. ').replace(/\bDr\b\.?/g, 'Dr.').replace(/\s+/g, ' ').trim();
  return [tidyTitle, shouting ? capitalise(rest) : rest].filter(Boolean).join(' ');
}

// "Dr. Sunanda Mitra Roy" → "SMR". Dept disambiguation is appended by the
// caller only when two teachers collide, e.g. "SM (Eco)".
export function autoInitials(name: string): string {
  const words = name
    .trim()
    .replace(TITLES, '')
    .split(/\s+/)
    .filter(Boolean);
  return words.map((w) => w[0].toUpperCase()).join('');
}

// "mon" / "MONDAY" / "Monday " → "Monday"; anything unrecognised → ''.
const WEEKDAY_PREFIXES: [string, string][] = [
  ['sun', 'Sunday'], ['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'],
  ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'],
];

export function normalizeWeekday(s: string): string {
  const l = s.trim().toLowerCase();
  if (!l) return '';
  const found = l.match(/\b(sun|mon|tue|wed|thu|fri|sat)/);
  const hit = found && WEEKDAY_PREFIXES.find(([p]) => p === found[1]);
  return hit ? hit[1] : '';
}

// Small edit distance for spelling-mismatch hints between the master list
// and form responses ("Sunanda Mitra" vs "Sunanda Mittra").
export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m || !n) return Math.max(m, n);
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

let counter = 0;
export function uid(prefix = 'id'): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`;
}
