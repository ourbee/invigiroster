/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import type { AppState, Assignment, DayBackup, DateKey, OffDayRule, Session, SolverReport, Teacher } from '../types';
import { dateSerial, invigilatorsNeeded, sessionSortKey } from '../types';
import { countsAsAvailable, onOffDay, statusOn } from './availability';

// Allocation rules:
//  - HARD: only people who said yes for the day; never anyone on leave.
//  - HARD: never two sessions on the same day … unless allowDoubleSession
//    (an explicit user opt-in; the solver never enables it by itself).
//  - P-Day (weekly off day), by offDayRule: 'never' gives no duty on it;
//    'last' (the default) only when nobody else is free; 'ignore' treats it as
//    any other day. Until December 2026 it was only a cross-check.
//  - SOFT: avoid consecutive CALENDAR days (05→06 is consecutive; 09→11 has
//    a rest day so it is fine). Given up before a P-Day is.
//    Every exception is listed in the report.
//  - Fairness: duties proportional to declared availability. Each slot goes
//    to the eligible teacher with the lowest assigned/quota ratio.
//  - Deterministic: ties break by fewest available days first, then name.

export interface SlotDemand {
  sessionId: string;
  roomId: string; // '' in suggestion mode
  count: number;
}

export function sessionDemand(s: Session): SlotDemand[] {
  if (s.rooms.length > 0) {
    return s.rooms.map((r) => ({ sessionId: s.id, roomId: r.id, count: invigilatorsNeeded(r.strength) }));
  }
  // Suggestion mode: no room split — estimate from the session total.
  return [{ sessionId: s.id, roomId: '', count: invigilatorsNeeded(s.totalCandidates || 0) }];
}

// A duty belongs to a session and one of its room groups ('' = the session
// pool). Once either is gone the duty is gone too; left behind, it still
// counted in the fairness table.
export function pruneAssignments(assignments: Assignment[], sessions: Session[]): Assignment[] {
  const slots = new Set(sessions.flatMap(sessionDemand).map((d) => `${d.sessionId}|${d.roomId}`));
  const kept = assignments.filter((a) => slots.has(`${a.sessionId}|${a.roomId}`));
  return kept.length === assignments.length ? assignments : kept;
}

interface Ledger {
  duties: Map<string, number>;
  quota: Map<string, number>;
  datesWorked: Map<string, Set<DateKey>>;
}

function buildLedger(teachers: Teacher[], sessions: Session[], locked: Assignment[], rule: OffDayRule): Ledger {
  const examDates = [...new Set(sessions.map((s) => s.date))];
  const totalSlots = sessions.flatMap(sessionDemand).reduce((n, d) => n + d.count, 0);
  const availCount = new Map<string, number>();
  let availSum = 0;
  for (const t of teachers) {
    const n = examDates.filter((d) => countsAsAvailable(t, d, rule)).length;
    availCount.set(t.id, n);
    availSum += n;
  }
  const quota = new Map<string, number>();
  for (const t of teachers) {
    // Proportional-to-availability quota; tiny floor so ratios stay finite.
    quota.set(t.id, availSum > 0 ? Math.max(((availCount.get(t.id) ?? 0) / availSum) * totalSlots, 0.001) : 0.001);
  }
  const duties = new Map<string, number>();
  const datesWorked = new Map<string, Set<DateKey>>();
  const byId = new Map(sessions.map((s) => [s.id, s]));
  for (const a of locked) {
    duties.set(a.teacherId, (duties.get(a.teacherId) ?? 0) + 1);
    const sess = byId.get(a.sessionId);
    if (sess) {
      const set = datesWorked.get(a.teacherId) ?? new Set();
      set.add(sess.date);
      datesWorked.set(a.teacherId, set);
    }
  }
  return { duties, quota, datesWorked };
}

// What may be given up to fill a slot, tried in this order.
interface Allow {
  consecutive: boolean;
  offDay: boolean;
  double: boolean;
}

function relaxations(rule: OffDayRule, allowDouble: boolean): Allow[] {
  const anyDay = rule === 'ignore';
  const steps = [
    { consecutive: false, offDay: anyDay, double: false },
    { consecutive: true, offDay: anyDay, double: false },
  ];
  if (rule === 'last') {
    steps.push({ consecutive: false, offDay: true, double: false }, { consecutive: true, offDay: true, double: false });
  }
  if (allowDouble) steps.push({ consecutive: true, offDay: rule !== 'never', double: true });
  return steps;
}

const nextToWorkedDay = (ledger: Ledger, t: Teacher, date: DateKey) =>
  [...(ledger.datesWorked.get(t.id) ?? [])].some((d) => Math.abs(dateSerial(d) - dateSerial(date)) === 1);

function eligible(t: Teacher, session: Session, ledger: Ledger, assignedThisSession: Set<string>, allow: Allow): boolean {
  if (statusOn(t, session.date) !== 'yes') return false;
  if (assignedThisSession.has(t.id)) return false;
  if (!allow.offDay && onOffDay(t, session.date)) return false;
  if (!allow.double && ledger.datesWorked.get(t.id)?.has(session.date)) return false;
  return allow.consecutive || !nextToWorkedDay(ledger, t, session.date);
}

function pick(teachers: Teacher[], ledger: Ledger): Teacher | null {
  let best: Teacher | null = null;
  let bestScore = Infinity;
  for (const t of teachers) {
    const ratio = (ledger.duties.get(t.id) ?? 0) / (ledger.quota.get(t.id) ?? 0.001);
    // Deterministic tie-break: lower quota (fewer available days) first, then name.
    const tie = (ledger.quota.get(t.id) ?? 0) + 1e-9;
    const score = ratio * 1e6 + tie * 10;
    if (score < bestScore || (score === bestScore && best && t.name < best.name)) {
      best = t;
      bestScore = score;
    }
  }
  return best;
}

export interface SolveResult {
  assignments: Assignment[];
  backups: DayBackup[];
  report: SolverReport;
}

export function solve(state: Pick<AppState, 'teachers' | 'sessions' | 'allowDoubleSession' | 'backupsPerDay' | 'offDayRule'>, lockedAssignments: Assignment[]): SolveResult {
  const teachers = state.teachers.filter((t) => !t.excluded);
  const sessions = [...state.sessions].sort(
    (a, b) => sessionSortKey(a) - sessionSortKey(b),
  );
  const locked = lockedAssignments.filter(
    (a) => sessions.some((s) => s.id === a.sessionId) && teachers.some((t) => t.id === a.teacherId),
  );

  const ledger = buildLedger(teachers, sessions, locked, state.offDayRule);
  const steps = relaxations(state.offDayRule, state.allowDoubleSession);
  const assignments: Assignment[] = [...locked];
  const report: SolverReport = { shortfalls: [], notes: [] };

  for (const session of sessions) {
    const assignedThisSession = new Set(locked.filter((a) => a.sessionId === session.id).map((a) => a.teacherId));
    for (const demand of sessionDemand(session)) {
      let need = demand.count - locked.filter((a) => a.sessionId === session.id && a.roomId === demand.roomId).length;
      let got = demand.count - need;
      while (need > 0) {
        let chosen: Teacher | null = null;
        for (const allow of steps) {
          chosen = pick(teachers.filter((t) => eligible(t, session, ledger, assignedThisSession, allow)), ledger);
          if (chosen) break;
        }
        if (!chosen) break;
        const when = `${session.date} (${session.session})`;
        if (ledger.datesWorked.get(chosen.id)?.has(session.date)) {
          report.notes.push(`${chosen.name}: two sessions on ${session.date}, which you allowed.`);
        } else if (nextToWorkedDay(ledger, chosen, session.date)) {
          report.notes.push(`${chosen.name}: consecutive-day duty on ${when}; no rested teacher was free.`);
        }
        if (state.offDayRule === 'last' && onOffDay(chosen, session.date)) {
          report.notes.push(`${chosen.name}: duty on own P-Day, ${when}; nobody else was free.`);
        }
        assignments.push({ sessionId: session.id, roomId: demand.roomId, teacherId: chosen.id, locked: false });
        assignedThisSession.add(chosen.id);
        ledger.duties.set(chosen.id, (ledger.duties.get(chosen.id) ?? 0) + 1);
        const set = ledger.datesWorked.get(chosen.id) ?? new Set();
        set.add(session.date);
        ledger.datesWorked.set(chosen.id, set);
        need--;
        got++;
      }
      if (need > 0) {
        report.shortfalls.push({ sessionId: session.id, needed: demand.count, got });
      }
    }
  }

  if (report.shortfalls.length) {
    const ways = [
      !state.allowDoubleSession && 'allow two sessions a day',
      state.offDayRule === 'never' && 'allow duties on P-Days as a last resort',
      'add invigilators or change their availability',
    ].filter(Boolean);
    report.notes.push(`To fill the gaps: ${ways.join(', or ')}. Then allocate again.`);
  }

  // Backups: PER DAY, as many as backupsPerDay asks for.
  // Eligible = available that day and assigned to NEITHER session that day,
  // so a backup can step into Morning or Afternoon. Backups do not count
  // toward fairness unless promoted (done at review, which converts them
  // into locked assignments).
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const workingByDate = new Map<DateKey, Set<string>>();
  for (const a of assignments) {
    const d = byId.get(a.sessionId)?.date;
    if (!d) continue;
    const set = workingByDate.get(d) ?? new Set();
    set.add(a.teacherId);
    workingByDate.set(d, set);
  }
  const backupCounts = new Map<string, number>();
  const backups: DayBackup[] = [];
  for (const date of [...new Set(sessions.map((s) => s.date))].sort((a, b) => dateSerial(a) - dateSerial(b))) {
    const working = workingByDate.get(date) ?? new Set();
    const pool = teachers
      .filter((t) => statusOn(t, date) === 'yes' && !working.has(t.id))
      .filter((t) => state.offDayRule !== 'never' || !onOffDay(t, date))
      .sort((a, b) => {
        // Someone on their P-Day is asked last.
        const off = state.offDayRule === 'last' ? Number(onOffDay(a, date)) - Number(onOffDay(b, date)) : 0;
        if (off) return off;
        const la = (ledger.duties.get(a.id) ?? 0) + (backupCounts.get(a.id) ?? 0) * 0.5;
        const lb = (ledger.duties.get(b.id) ?? 0) + (backupCounts.get(b.id) ?? 0) * 0.5;
        return la - lb || a.name.localeCompare(b.name);
      });
    const take = Math.min(pool.length, Math.max(state.backupsPerDay, 0));
    const ids = pool.slice(0, take).map((t) => t.id);
    ids.forEach((id) => backupCounts.set(id, (backupCounts.get(id) ?? 0) + 1));
    if (ids.length < state.backupsPerDay) {
      report.notes.push(`Only ${ids.length} of ${state.backupsPerDay} backups found for ${date}; everyone else who is free is already on duty.`);
    }
    backups.push({ date, teacherIds: ids });
  }

  return { assignments, backups, report };
}

// Duty counts for the fairness table at review.
export function dutyTable(state: Pick<AppState, 'teachers' | 'sessions' | 'assignments' | 'offDayRule'>) {
  const examDates = [...new Set(state.sessions.map((s) => s.date))];
  const current = pruneAssignments(state.assignments, state.sessions);
  const dateOf = new Map(state.sessions.map((s) => [s.id, s.date]));
  return state.teachers
    .filter((t) => !t.excluded)
    .map((t) => {
      const own = current.filter((a) => a.teacherId === t.id);
      const availableDays = examDates.filter((d) => countsAsAvailable(t, d, state.offDayRule)).length;
      const offDayDuties = own.filter((a) => onOffDay(t, dateOf.get(a.sessionId) ?? '')).length;
      return { teacher: t, duties: own.length, availableDays, offDayDuties };
    })
    .sort((a, b) => b.duties - a.duties || a.teacher.name.localeCompare(b.teacher.name));
}
