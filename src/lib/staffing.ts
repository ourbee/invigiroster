/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import type { AppState, Session } from '../types';
import { dateSerial } from '../types';
import { onOffDay, statusOn } from './availability';
import { pruneAssignments, sessionDemand } from './solver';

// The state every count and document should be built from: only duties and
// backup days that still belong to something on the calendar.
export function currentRoster(state: AppState): AppState {
  const dates = new Set(state.sessions.map((s) => s.date));
  return {
    ...state,
    assignments: pruneAssignments(state.assignments, state.sessions),
    backups: state.backups.filter((b) => dates.has(b.date)),
  };
}

export interface Staffing {
  shortfalls: { sessionId: string; needed: number; got: number }[];
  problems: string[];
  offDayDuties: string[]; // duties on someone's own P-Day
}

// Mistakes in the calendar itself, whichever step they are noticed on.
export function calendarProblems(sessions: Session[]): string[] {
  const out: string[] = [];
  const seen = new Map<string, number>();
  for (const s of sessions) {
    if (!dateSerial(s.date)) out.push(`A ${s.session.toLowerCase()} session has no date.`);
    const key = `${s.date} ${s.session.toLowerCase()}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  for (const [key, n] of seen) {
    if (n > 1 && dateSerial(key.slice(0, 10))) out.push(`${key} is on the calendar ${n} times, so its duties are counted ${n} times. Keep one.`);
  }
  return out;
}

// The roster as it stands NOW. The solver's own report describes the moment it
// ran, and goes stale with the first manual change.
export function checkStaffing(state: Pick<AppState, 'teachers' | 'sessions' | 'assignments' | 'backups' | 'allowDoubleSession' | 'offDayRule'>): Staffing {
  const teacherById = new Map(state.teachers.map((t) => [t.id, t]));
  const assignments = pruneAssignments(state.assignments, state.sessions);
  const shortfalls: Staffing['shortfalls'] = [];
  const problems = calendarProblems(state.sessions);
  const offDayDuties: string[] = [];
  const perDay = new Map<string, number>();

  for (const s of state.sessions) {
    const here = assignments.filter((a) => a.sessionId === s.id);
    let needed = 0;
    let got = 0;
    for (const d of sessionDemand(s)) {
      needed += d.count;
      // Extra people in one room do not staff another.
      got += Math.min(d.count, here.filter((a) => a.roomId === d.roomId).length);
    }
    if (got < needed) shortfalls.push({ sessionId: s.id, needed, got });

    for (const a of here) {
      const t = teacherById.get(a.teacherId);
      if (!t) {
        problems.push(`${s.date} (${s.session}): someone on duty is no longer in the invigilator list.`);
        continue;
      }
      if (t.excluded) problems.push(`${t.name} is on duty on ${s.date} (${s.session}) but is not included as an invigilator.`);
      else if (statusOn(t, s.date) === 'leave') problems.push(`${t.name} is on duty on ${s.date} (${s.session}) but is on leave.`);
      else if (statusOn(t, s.date) !== 'yes') problems.push(`${t.name} is on duty on ${s.date} (${s.session}) but is not available that day.`);
      if (onOffDay(t, s.date)) offDayDuties.push(`${t.name}, ${s.date} (${s.session})`);
      const key = `${t.id}|${s.date}`;
      perDay.set(key, (perDay.get(key) ?? 0) + 1);
    }
  }

  if (state.offDayRule === 'never') problems.push(...offDayDuties.map((d) => `Duty on own P-Day: ${d}.`));

  for (const b of state.backups) {
    for (const id of b.teacherIds) {
      const t = teacherById.get(id);
      if (!t) continue;
      if (perDay.has(`${id}|${b.date}`)) problems.push(`${t.name} is a backup on ${b.date} but already has a duty that day.`);
      else if (t.excluded || statusOn(t, b.date) !== 'yes') problems.push(`${t.name} is a backup on ${b.date} but is not available that day.`);
    }
  }

  if (!state.allowDoubleSession) {
    for (const [key, n] of perDay) {
      if (n < 2) continue;
      const [id, date] = key.split('|');
      problems.push(`${teacherById.get(id)?.name} has ${n} duties on ${date}.`);
    }
  }
  return { shortfalls, problems, offDayDuties };
}
