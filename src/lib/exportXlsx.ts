/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import * as XLSX from 'xlsx';
import type { AppState, DateKey, Teacher } from '../types';
import { dateSerial, weekdayOf } from '../types';
import { initialsDisplay } from './exportDocx';

// Matrix layout requested by the college: invigilator names down the rows,
// exam dates across the columns, a tick on assigned days, Total at the end.

function dateHeader(d: DateKey): string {
  return `${d} (${weekdayOf(d).slice(0, 3)})`;
}

function matrixSheet(
  state: AppState,
  title: string,
  dates: DateKey[],
  teachers: Teacher[],
  countFor: (t: Teacher, d: DateKey) => number,
): XLSX.WorkSheet {
  const head = [
    [`${state.centre.name.toUpperCase()}${state.centre.code ? ` (${state.centre.code})` : ''}`],
    [state.centre.examName],
    [title],
    [],
    ['Name', 'Initials', ...dates.map(dateHeader), 'Total'],
  ];
  const initials = initialsDisplay(state.teachers);
  const body = teachers.map((t) => {
    const cells = dates.map((d) => {
      const n = countFor(t, d);
      return n === 0 ? '' : n === 1 ? '✓' : `✓ ×${n}`; // ×2 = both sessions that day
    });
    const total = dates.reduce((n, d) => n + countFor(t, d), 0);
    return [t.name, initials.get(t.id) ?? t.initials, ...cells, total];
  });
  const ws = XLSX.utils.aoa_to_sheet([...head, ...body]);
  ws['!cols'] = [{ wch: 28 }, { wch: 10 }, ...dates.map(() => ({ wch: 16 })), { wch: 7 }];
  return ws;
}

export function downloadDutySummaryXlsx(state: AppState, fileBase: string): void {
  const dates = [...new Set(state.sessions.map((s) => s.date))].sort((a, b) => dateSerial(a) - dateSerial(b));
  const sessionsByDate = new Map<DateKey, string[]>();
  for (const s of state.sessions) sessionsByDate.set(s.date, [...(sessionsByDate.get(s.date) ?? []), s.id]);
  const teachers = state.teachers.filter((t) => !t.excluded).sort((a, b) => a.name.localeCompare(b.name));
  const ws = matrixSheet(state, 'Invigilation duties — person-wise', dates, teachers, (t, d) =>
    state.assignments.filter((a) => a.teacherId === t.id && (sessionsByDate.get(d) ?? []).includes(a.sessionId)).length,
  );
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Duty summary');
  XLSX.writeFile(wb, `${fileBase}-person-wise.xlsx`);
}

export function downloadBackupsXlsx(state: AppState, fileBase: string): void {
  const dates = [...state.backups].sort((a, b) => dateSerial(a.date) - dateSerial(b.date)).map((b) => b.date);
  const onDate = new Map(state.backups.map((b) => [b.date, new Set(b.teacherIds)]));
  const teachers = state.teachers
    .filter((t) => state.backups.some((b) => b.teacherIds.includes(t.id)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const ws = matrixSheet(state, 'Backup invigilators — day-wise', dates, teachers, (t, d) =>
    onDate.get(d)?.has(t.id) ? 1 : 0,
  );
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Backups');
  XLSX.writeFile(wb, `${fileBase}-backups.xlsx`);
}
