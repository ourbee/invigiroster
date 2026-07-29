/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import type { DateKey, SessionName, Session, SubjectEntry } from '../types';
import { uid } from './normalize';

export interface SummaryParseResult {
  sessions: Session[];
  centreName: string;
  centreCode: string;
  examName: string;
  warnings: string[];
}

// The UoC Top Sheet Summary is several tables (one per course family:
// "Four Year B.A.", "Three Year B.Sc.", …) over the same centre and dates.
// Rows: Srl | Date | Session | Subject | TopSheetNo | Page | Candidates.
// Totals per date+session must be aggregated ACROSS families, and subject
// codes repeat across families, so family is kept on every entry.
// Visual column order (plain text extraction and OCR):
//   Srl | Date | Session | Subject | TopSheetNo | Page | Candidates
const ROW_RE = /^\d+\s+(\d{2}-\d{2}-\d{4})\s+(Morning|Afternoon|Evening)\s+([A-Z]{3,5}\d?)\s+\d+\s+\d+\s+(\d+)$/;
// pdf.js emits the same rows with the subject LAST and the three small
// numbers (page / candidates / serial) in an unstable order — observed both
// "page cand srl" and "cand page srl". The serial is always last; the page
// column is the token equal to 1.
const ROW_RE_SUBJ_LAST = /^\d{1,6}\s+(\d{2}-\d{2}-\d{4})\s+(Morning|Afternoon|Evening)\s+(\d{1,4})\s+(\d{1,4})\s+\d{1,4}\s+([A-Z]{3,5}\d?)$/;
const TOTAL_RE = /total:?\s/i;
const FAMILY_RE = /(Four|Three|Two|Five)\s*Year\s*B\.?\s*(A|Sc|Com)\b/i;
const CENTRE_RE = /Centre:\s*(\d+)\s*-\s*(.+)/i;

export function linesToSessions(lines: string[]): SummaryParseResult {
  const warnings: string[] = [];
  let family = '';
  let centreName = '';
  let centreCode = '';
  let examName = '';
  const map = new Map<string, { date: DateKey; session: SessionName; subjects: SubjectEntry[] }>();
  let checksumTotal = 0;
  let checksumRows = 0;
  let checksums = 0;
  let parsedRows = 0;

  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    const fam = line.match(FAMILY_RE);
    if (fam) {
      family = `${fam[1]}Y B.${fam[2] === 'Sc' ? 'Sc.' : fam[2] === 'Com' ? 'Com.' : 'A.'}`.replace('FourY', '4Y').replace('ThreeY', '3Y').replace('TwoY', '2Y').replace('FiveY', '5Y');
      if (!examName) {
        const em = line.match(/(Semester\s*-?\s*[IVX\d]+\s*Examination[^(]*(\([^)]*\))?)/i);
        if (em) examName = em[1].trim();
      }
    }
    const cm = line.match(CENTRE_RE);
    if (cm) {
      centreCode = cm[1];
      centreName = cm[2].replace(/\s+/g, ' ').trim();
    }
    if (TOTAL_RE.test(line)) {
      // "Total: 29 398" — row count and candidate total for one table.
      // Candidates ≥ rows always (each row has ≥1 candidate), so max = total.
      const nums = (line.match(/\d+/g) ?? []).map(Number);
      if (nums.length === 2) {
        checksumTotal += Math.max(...nums);
        checksumRows += Math.min(...nums);
        checksums++;
      }
      continue;
    }
    const rm = line.match(ROW_RE);
    const rs = rm ? null : line.match(ROW_RE_SUBJ_LAST);
    if (rm || rs) {
      let count: number;
      if (rm) {
        count = parseInt(rm[4], 10);
      } else {
        const a = parseInt(rs![3], 10);
        const b = parseInt(rs![4], 10);
        // One of a/b is the Page column (virtually always 1); the other is
        // the candidate count. When both are 1 the answer is 1 either way.
        if (b === 1) count = a;
        else if (a === 1) count = b;
        else {
          count = Math.max(a, b);
          warnings.push(`Ambiguous row "${line}" — read ${count} candidates; verify on the calendar step.`);
        }
      }
      const m = (rm ?? rs)!;
      const date = m[1].replace(/-/g, '/') as DateKey;
      const session = m[2] as SessionName;
      const code = rm ? rm[3] : rs![5];
      const key = `${date}|${session}`;
      const entry = map.get(key) ?? { date, session, subjects: [] };
      entry.subjects.push({ code, family: family || '?', count });
      map.set(key, entry);
      parsedRows++;
    }
  }

  if (map.size === 0) {
    throw new Error('No exam rows recognised. Expected Top Sheet Summary rows like "1 05-09-2024 Morning BGNM 6869 1 3".');
  }
  if (!family) warnings.push('Course-family headings not detected — subjects tagged "?" family.');

  // Verify against the document's own "Total" lines — the built-in checksum.
  if (checksums > 0) {
    const parsedTotal = [...map.values()].reduce((n, e) => n + e.subjects.reduce((x, s) => x + s.count, 0), 0);
    if (parsedRows !== checksumRows) {
      warnings.push(`Read ${parsedRows} exam rows but the document's Total lines say ${checksumRows} — some rows were missed; verify the calendar.`);
    }
    if (parsedTotal !== checksumTotal) {
      warnings.push(`Candidate counts add to ${parsedTotal} but the document's Total lines say ${checksumTotal} — verify every session's total on the calendar step.`);
    }
  }

  const sortKey = (s: { date: DateKey; session: SessionName }) => {
    const [d, m, y] = s.date.split('/').map(Number);
    return y * 10000 + m * 100 + d + (s.session === 'Morning' ? 0 : s.session === 'Afternoon' ? 0.5 : 0.75);
  };

  const sessions: Session[] = [...map.values()]
    .sort((a, b) => sortKey(a) - sortKey(b))
    .map((e) => ({
      id: uid('s'),
      date: e.date,
      session: e.session,
      courseLabel: '',
      timing: e.session === 'Morning' ? '10 A.M. – 1 P.M.' : '2 P.M. – 5 P.M.',
      reportingTime: e.session === 'Morning' ? '9:30 A.M.' : '1:30 P.M.',
      subjects: e.subjects,
      totalCandidates: e.subjects.reduce((n, s) => n + s.count, 0),
      rooms: [],
      roomsFromHallMap: false,
    }));

  return { sessions, centreName, centreCode, examName, warnings };
}
