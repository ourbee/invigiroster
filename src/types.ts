/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

// ISO-ish date key used everywhere: "dd/mm/yyyy"
export type DateKey = string;
export type SessionName = 'Morning' | 'Afternoon' | 'Evening';

// 'unknown' = not answered, or an answer that could not be read. Only 'yes'
// gets duties.
export type Availability = 'yes' | 'no' | 'leave' | 'unknown';

export interface LeaveRange {
  from: DateKey;
  to: DateKey;
}

// Duties on someone's own P-Day (weekly off day).
export type OffDayRule = 'never' | 'last' | 'ignore';

export interface Teacher {
  id: string;
  name: string; // display name, cleaned
  normKey: string; // normalization key used for dedupe
  initials: string; // e.g. "SM (Eco)" — editable
  dept: string;
  offDay: string; // P-Day: weekday name or ''; see OffDayRule
  availability: Record<DateKey, Availability>;
  leaves?: LeaveRange[]; // periods; they apply to any exam date inside them
  // Provenance for the review screen
  source: 'form' | 'master' | 'manual';
  duplicatesDropped: number; // earlier form submissions replaced by latest
  excluded: boolean; // user can drop someone from the pool without deleting
}

export interface SubjectEntry {
  code: string;
  family: string; // e.g. "4Y B.A." — subject codes repeat across families
  count: number;
}

// A room group: strength drives ceil(strength/20) invigilators.
// roomNo may be '' (blank in output for manual fill) when HallMap data is absent.
export interface RoomGroup {
  id: string;
  roomNo: string;
  strength: number;
  subjects: string[]; // display strings e.g. "MPLS (08)"
}

export interface Session {
  id: string;
  date: DateKey;
  session: SessionName;
  courseLabel: string; // e.g. "MN-1 (MINOR)" — entered at review
  timing: string; // e.g. "10 A.M. – 1 P.M."
  reportingTime: string; // e.g. "9:30 A.M."
  subjects: SubjectEntry[];
  totalCandidates: number;
  rooms: RoomGroup[]; // empty ⇒ suggestion mode (no HallMap data)
  roomsFromHallMap: boolean;
}

export interface Assignment {
  sessionId: string;
  roomId: string; // '' in suggestion mode (pool assignment, no room split)
  teacherId: string;
  locked: boolean; // pinned by user; survives re-solve
}

export interface DayBackup {
  date: DateKey;
  teacherIds: string[];
}

export interface SignatureLine {
  name: string;
  role: string;
}

export interface SolverReport {
  shortfalls: { sessionId: string; needed: number; got: number }[];
  notes: string[];
}

// One row of the master faculty list — kept in state so it can be re-merged
// whenever the availability form is (re)uploaded, in either order.
export interface MasterRow {
  name: string;
  initials: string;
  dept: string;
  offDay: string;
}

// Upload-box chip, persisted so navigating away from Upload keeps the chips.
export interface UploadChip {
  file: string;
  info: string;
  warnings: string[];
  error: string;
}

export type UploadKey = 'avail' | 'summary' | 'hallmap' | 'master';

export interface AppState {
  centre: { name: string; address: string; code: string; examName: string };
  teachers: Teacher[];
  sessions: Session[];
  assignments: Assignment[];
  backups: DayBackup[];
  backupsPerDay: number;
  allowDoubleSession: boolean; // opt-in checkbox only, never automatic
  offDayRule: OffDayRule;
  signatures: SignatureLine[];
  report: SolverReport | null;
  step: StepId;
  // Which form date-columns exist, in order — kept for the grid even when
  // a date has no exam (reconciliation display).
  formDates: DateKey[];
  masterRows: MasterRow[];
  uploads: Partial<Record<UploadKey, UploadChip>>;
}

export type StepId = 'dashboard' | 'upload' | 'people' | 'calendar' | 'allocate' | 'export';

export const STEP_ORDER: StepId[] = ['dashboard', 'upload', 'people', 'calendar', 'allocate', 'export'];

export const INVIGILATORS_PER = 20; // 1 invigilator per 20 students, ceil

export function invigilatorsNeeded(strength: number): number {
  return Math.max(1, Math.ceil(strength / INVIGILATORS_PER));
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function weekdayOf(d: DateKey): string {
  const m = d.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '';
  const dt = new Date(+m[3], +m[2] - 1, +m[1]);
  return Number.isNaN(dt.getTime()) ? '' : WEEKDAYS[dt.getDay()];
}

const SESSION_ORDER: Record<string, number> = { Morning: 0, Afternoon: 1, Evening: 2 };

export function sessionSortKey(s: { date: DateKey; session: SessionName }): number {
  return dateSerial(s.date) * 4 + (SESSION_ORDER[s.session] ?? 3);
}

export function dateSerial(d: DateKey): number {
  const m = d.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return 0;
  return Date.UTC(+m[3], +m[2] - 1, +m[1]) / 86400000;
}

export function dateFromSerial(serial: number): DateKey {
  const d = new Date(serial * 86400000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

export function emptyState(): AppState {
  return {
    centre: { name: '', address: '', code: '', examName: '' },
    teachers: [],
    sessions: [],
    assignments: [],
    backups: [],
    backupsPerDay: 2,
    allowDoubleSession: false,
    offDayRule: 'last',
    // One OIC is mandatory; JOICs (0…n) are added by the user on Export.
    signatures: [{ name: '', role: 'OIC' }],
    report: null,
    step: 'dashboard',
    formDates: [],
    masterRows: [],
    uploads: {},
  };
}
