/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalAlign,
  WidthType,
} from 'docx';
import type { AppState, Session, Teacher } from '../types';
import { dateSerial, invigilatorsNeeded, weekdayOf, sessionSortKey } from '../types';

const FONT = 'Times New Roman';

// Roster shows initials; when two teachers share initials, the department
// disambiguates, e.g. "SM (Eco)" vs "SM (History)" — as in the real sample.
export function initialsDisplay(teachers: Teacher[]): Map<string, string> {
  const byIni = new Map<string, Teacher[]>();
  for (const t of teachers) {
    const list = byIni.get(t.initials) ?? [];
    list.push(t);
    byIni.set(t.initials, list);
  }
  const out = new Map<string, string>();
  for (const [ini, list] of byIni) {
    for (const t of list) {
      out.set(t.id, list.length > 1 && t.dept ? `${ini} (${t.dept})` : ini);
    }
  }
  return out;
}

function run(text: string, opts: { bold?: boolean; size?: number; underline?: boolean } = {}): TextRun {
  return new TextRun({
    text,
    bold: opts.bold ?? false,
    font: FONT,
    size: opts.size ?? 24,
    underline: opts.underline ? { type: UnderlineType.SINGLE } : undefined,
  });
}

function para(children: TextRun[], opts: { align?: (typeof AlignmentType)[keyof typeof AlignmentType]; after?: number } = {}): Paragraph {
  return new Paragraph({ alignment: opts.align, spacing: { after: opts.after ?? 60 }, children });
}

function cell(paragraphs: Paragraph[], opts: { width?: number; rowSpan?: number } = {}): TableCell {
  return new TableCell({
    width: opts.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
    rowSpan: opts.rowSpan,
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 100, bottom: 100, left: 100, right: 100 },
    children: paragraphs,
  });
}

function centered(text: string, opts: { bold?: boolean; size?: number } = {}): Paragraph {
  return para([run(text, opts)], { align: AlignmentType.CENTER });
}

interface SessionPageOpts {
  withBackups: boolean;
  initials: Map<string, string>;
}

function sessionPage(state: AppState, s: Session, opts: SessionPageOpts, isLast: boolean): (Paragraph | Table)[] {
  const teacherById = new Map(state.teachers.map((t) => [t.id, t]));
  const day = weekdayOf(s.date).toUpperCase();
  const issueDate = new Date();
  const issueStr = `${String(issueDate.getDate()).padStart(2, '0')}/${String(issueDate.getMonth() + 1).padStart(2, '0')}/${issueDate.getFullYear()}`;

  const staffFor = (roomId: string) =>
    state.assignments
      .filter((a) => a.sessionId === s.id && a.roomId === roomId)
      .map((a) => opts.initials.get(a.teacherId) ?? teacherById.get(a.teacherId)?.initials ?? '?')
      .join(', ');

  // Room rows: real rooms if present, otherwise the single pooled group with
  // Room No. left blank for manual entry.
  const roomRows = s.rooms.length
    ? s.rooms.map((r) => ({
        roomId: r.id,
        roomNo: r.roomNo,
        subjects: r.subjects.length ? r.subjects : s.subjects.map((x) => `${x.code} (${String(x.count).padStart(2, '0')})`),
        strength: r.strength,
      }))
    : [
        {
          roomId: '',
          roomNo: '',
          subjects: s.subjects.map((x) => `${x.code} (${String(x.count).padStart(2, '0')})`),
          strength: s.totalCandidates,
        },
      ];

  const header: Paragraph[] = [
    centered(`${state.centre.name.toUpperCase()}${state.centre.code ? ` (${state.centre.code})` : ''}`, { bold: true, size: 28 }),
    centered(state.centre.address, { bold: true }),
    centered(state.centre.examName, { bold: true }),
    new Paragraph({
      tabStops: [{ type: 'right' as const, position: 9600 }],
      spacing: { after: 120 },
      children: [run('Invigilation and Exam-related Duties', { bold: true }), new TextRun({ text: `\tDate: ${issueStr}`, bold: true, font: FONT, size: 24 })],
    }),
    para([run('Date of Examination: ', { bold: true }), run(`${s.date.replace(/\//g, '.')} (${day})`, { bold: true, underline: true })]),
    para([run('Course: ', { bold: true }), run(s.courseLabel)]),
    para([run('Session: ', { bold: true }), run(`${s.session}${s.timing ? ` (${s.timing})` : ''}`)]),
    para([run('Reporting Time: ', { bold: true }), run(s.reportingTime)], { after: 160 }),
  ];

  const headRow = new TableRow({
    tableHeader: true,
    children: ['Date', 'Subject Code (Strength)', 'Room No.', 'Total No. of Candidates', 'Teaching Staff'].map((h, i) =>
      cell([centered(h, { bold: true })], { width: [18, 26, 14, 16, 26][i] }),
    ),
  });

  const bodyRows = roomRows.map(
    (r, i) =>
      new TableRow({
        children: [
          ...(i === 0
            ? [
                cell(
                  [centered(`${s.date.replace(/\//g, '.')}`, { bold: true }), centered(`(${day})`, { bold: true }), centered(`(${s.session.toUpperCase()})`, { bold: true })],
                  { rowSpan: roomRows.length },
                ),
              ]
            : []),
          cell(r.subjects.map((x) => para([run(x, { bold: true })], { align: AlignmentType.CENTER, after: 80 }))),
          cell([centered(r.roomNo, { bold: true })]),
          cell([centered(String(r.strength || ''), { bold: true })]),
          cell([centered(staffFor(r.roomId) || (s.rooms.length ? '' : '— see pool below —'), { bold: true })]),
        ],
      }),
  );

  const table = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headRow, ...bodyRows],
  });

  const after: (Paragraph | Table)[] = [];

  // Suggestion mode (no HallMap rooms): print the assigned pool by name.
  if (!s.rooms.length) {
    const pool = state.assignments
      .filter((a) => a.sessionId === s.id)
      .map((a) => teacherById.get(a.teacherId)?.name ?? '?')
      .join(', ');
    after.push(
      para([run(`Invigilators for this session (${invigilatorsNeeded(s.totalCandidates || 0)} estimated from ${s.totalCandidates} candidates): `, { bold: true }), run(pool)], { after: 120 }),
    );
  }

  if (opts.withBackups) {
    const bk = state.backups.find((b) => b.date === s.date);
    const names = (bk?.teacherIds ?? []).map((id) => `${teacherById.get(id)?.name ?? '?'} (${opts.initials.get(id) ?? ''})`).join(', ');
    after.push(para([run('Backup Invigilators (day): ', { bold: true }), run(names || '—')], { after: 120 }));
  }

  // Signature block
  const sig = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE },
      left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE },
      insideHorizontal: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE },
    },
    rows: [
      new TableRow({
        children: state.signatures
          .filter((x) => x.name || x.role)
          .concat([{ name: 'Principal', role: '' }])
          .map((x) =>
            cell(
              [
                para([run('')], { after: 400 }),
                centered(x.name, { bold: true }),
                centered(x.role, { size: 20 }),
              ],
            ),
          ),
      }),
    ],
  });

  const out: (Paragraph | Table)[] = [...header, table, para([run('')], { after: 100 }), ...after, sig];
  if (!isLast) out.push(new Paragraph({ children: [new PageBreak()] }));
  return out;
}

function sortedSessions(state: AppState): Session[] {
  return [...state.sessions].sort((a, b) => sessionSortKey(a) - sessionSortKey(b));
}

export async function buildRosterDocx(state: AppState, withBackups: boolean): Promise<Blob> {
  const initials = initialsDisplay(state.teachers);
  const sessions = sortedSessions(state);
  const children = sessions.flatMap((s, i) => sessionPage(state, s, { withBackups, initials }, i === sessions.length - 1));
  const doc = new Document({ sections: [{ properties: {}, children }] });
  return Packer.toBlob(doc);
}

export async function buildBackupsDocx(state: AppState): Promise<Blob> {
  const teacherById = new Map(state.teachers.map((t) => [t.id, t]));
  const initials = initialsDisplay(state.teachers);
  const rows = [
    new TableRow({
      tableHeader: true,
      children: ['Date', 'Day', 'Backup Invigilators'].map((h, i) => cell([centered(h, { bold: true })], { width: [20, 20, 60][i] })),
    }),
    ...[...state.backups]
      .sort((a, b) => dateSerial(a.date) - dateSerial(b.date))
      .map(
        (b) =>
          new TableRow({
            children: [
              cell([centered(b.date.replace(/\//g, '.'), { bold: true })]),
              cell([centered(weekdayOf(b.date))]),
              cell([para([run(b.teacherIds.map((id) => `${teacherById.get(id)?.name ?? '?'} (${initials.get(id) ?? ''})`).join(', '))])]),
            ],
          }),
      ),
  ];
  const doc = new Document({
    sections: [
      {
        children: [
          centered(`${state.centre.name.toUpperCase()}${state.centre.code ? ` (${state.centre.code})` : ''}`, { bold: true, size: 28 }),
          centered(state.centre.examName, { bold: true }),
          centered('Backup Invigilators — day-wise', { bold: true }),
          para([run('')], { after: 160 }),
          new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }),
        ],
      },
    ],
  });
  return Packer.toBlob(doc);
}

export async function buildSlipsDocx(state: AppState): Promise<Blob> {
  const initials = initialsDisplay(state.teachers);
  const byId = new Map(state.sessions.map((s) => [s.id, s]));
  const children: (Paragraph | Table)[] = [
    centered(`${state.centre.name.toUpperCase()} — Invigilation duty summary (person-wise)`, { bold: true, size: 26 }),
    para([run('')], { after: 120 }),
  ];
  const teachers = [...state.teachers].filter((t) => !t.excluded).sort((a, b) => a.name.localeCompare(b.name));
  for (const t of teachers) {
    const mine = state.assignments
      .filter((a) => a.teacherId === t.id)
      .map((a) => byId.get(a.sessionId))
      .filter((s): s is Session => !!s)
      .sort((a, b) => dateSerial(a.date) - dateSerial(b.date));
    const myBackups = state.backups.filter((b) => b.teacherIds.includes(t.id)).map((b) => b.date);
    if (!mine.length && !myBackups.length) continue;
    children.push(
      para([run(`${t.name} (${initials.get(t.id) ?? t.initials})`, { bold: true })], { after: 40 }),
      ...mine.map((s) => para([run(`  •  ${s.date.replace(/\//g, '.')} (${weekdayOf(s.date)}) — ${s.session}${s.timing ? `, ${s.timing}` : ''}`)], { after: 20 })),
      ...(myBackups.length ? [para([run(`  •  Backup on: ${myBackups.map((d) => d.replace(/\//g, '.')).join(', ')}`, { size: 22 })], { after: 20 })] : []),
      para([run('')], { after: 100 }),
    );
  }
  const doc = new Document({ sections: [{ children }] });
  return Packer.toBlob(doc);
}
