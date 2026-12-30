/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import type { SubjectEntry } from '../types';

// "MECO (19)"; where B.A. and B.Sc. share a code, "MECO B.A. (19)".
export function subjectNames(subjects: SubjectEntry[]): string[] {
  return subjects.map((x) => {
    const families = subjects.filter((y) => y.code === x.code).map((y) => y.family);
    const count = `(${String(x.count).padStart(2, '0')})`;
    if (families.includes('?') || families.length === 1 || new Set(families).size < families.length) return `${x.code} ${count}`;
    const degrees = families.map((f) => f.replace(/^\d+Y\s+/, ''));
    const short = new Set(degrees).size === degrees.length;
    return `${x.code} ${short ? x.family.replace(/^\d+Y\s+/, '') : x.family} ${count}`;
  });
}

// "MPLS (18);  MECO B.Sc. (4)" → ["MPLS (18)", "MECO B.Sc. (4)"]
export function parseSubjects(s: string): string[] {
  return s
    .split(';')
    .map((x) => x.replace(/\s+/g, ' ').trim())
    .filter((x) => /^[A-Z0-9&./-]{2,12}(?:\s[A-Za-z0-9. /-]+)?\s*\(\d+\)$/.test(x));
}
