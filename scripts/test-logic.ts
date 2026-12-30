/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

// Checks of the rules on made-up data. Run: npm test
// The last one also needs the real summary kept in test/, which is not in git.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import type { AppState, Session, Teacher } from '../src/types';
import { emptyState, weekdayOf } from '../src/types';
import { addLeave, setDay, statusOn } from '../src/lib/availability';
import { initialsClashes } from '../src/lib/initials';
import { mergeRooms, moveIntoRooms, mergeSessions, mergeTeachers, newSession } from '../src/lib/merge';
import { parseSubjects, subjectNames } from '../src/lib/subjects';
import { autoInitials, cleanName, normKey, normalizeWeekday } from '../src/lib/normalize';
import { cellToAvailability, dateFromHeader, parseAvailabilityGrids, parseAvailabilityWorkbook } from '../src/lib/parseAvailability';
import { dutyTable, solve } from '../src/lib/solver';
import { checkStaffing } from '../src/lib/staffing';
import { linesToSessions } from '../src/lib/summaryCore';

let failed = 0;
function test(name: string, run: () => void) {
  try {
    run();
    console.log(`ok    ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}\n      ${(e as Error).message}`);
  }
}

// 07/09/2026 is a Monday.
const MON = '07/09/2026';
const TUE = '08/09/2026';
const THU = '10/09/2026';
const teacher = (name: string, over: Partial<Teacher> = {}): Teacher => ({
  id: name, name, normKey: normKey(name), initials: autoInitials(name), dept: '', offDay: '',
  availability: { [MON]: 'yes', [TUE]: 'yes', [THU]: 'yes' }, source: 'form', duplicatesDropped: 0, excluded: false, ...over,
});
const session = (date: string, candidates: number, part: Session['session'] = 'Morning'): Session => ({
  ...newSession(date, part), totalCandidates: candidates,
});
const run = (over: Partial<AppState>) => {
  const state = { ...emptyState(), ...over };
  const result = solve(state, state.assignments);
  return { ...result, staffing: checkStaffing({ ...state, ...result }) };
};

test('answers: yes, no, leave and unclear ones are told apart', () => {
  const read = (words: string[]) => [...new Set(words.map(cellToAvailability))].join();
  assert.equal(read(['Yes', 'available', '✓', 'Availability', 'TRUE', 'Yes, both sessions', 'Morning, Afternoon']), 'yes');
  assert.equal(read(['', 'No', 'Not free', 'Not available', 'P-Day', 'off day', '—', 'x', 'busy']), 'no');
  assert.equal(read(['Leave', 'On leave', 'CL', 'Medical leave', 'Maternity Leave', 'CCL', 'No (on leave)']), 'leave');
  assert.equal(read(['Only morning', 'Yes, morning only', 'Not on leave', 'maybe', 'will confirm']), 'unknown');
});

test('unclear answers are reported, not guessed', () => {
  const r = parseAvailabilityGrids([[['Name', MON], ['Asha Roy', 'maybe']]], 'x');
  assert.ok(r.warnings.some((w) => w.includes('"maybe" (Asha Roy')));
});

test('P-Day headers and values are read', () => {
  for (const header of ['P-Day', 'P Day', 'PDay', 'Off day', 'Weekly Off', 'Preparatory Day']) {
    const r = parseAvailabilityGrids([[['Name', header, MON], ['Asha Roy', 'Thurs', 'Yes']]], 'x');
    assert.equal(r.teachers[0].offDay, 'Thursday', header);
  }
  assert.equal(normalizeWeekday('every Monday'), 'Monday');
  const two = parseAvailabilityGrids([[['Name', 'P-Day', MON], ['Asha Roy', 'Mon & Thu', 'Yes']]], 'x');
  assert.ok(two.warnings.some((w) => w.includes('more than one day')));
});

test('dates in headers', () => {
  for (const h of ['[05/09/2026 (Saturday)]', '5-9-2026', '05.09.2026', '2026-09-05', '5 Sept 2026', '5th September, 2026']) {
    assert.equal(dateFromHeader(h), '05/09/2026', h);
  }
  assert.equal(dateFromHeader('25/13/2026'), null);
});

test('titles are removed without eating names', () => {
  const names = ['Mrinal Sen', 'Dripta Roy', 'Shriya Das', 'Dr. Mrinmoyee Pal', 'Dr.Shefali Mitra Rao', 'Prof. (Dr.) A Basu'];
  assert.deepEqual(names.slice(0, 5).map(autoInitials), ['MS', 'DR', 'SD', 'MP', 'SMR']);
  assert.equal(normKey('Smt. Mrinal  SEN'), normKey('Mrinal Sen'));
});

test('names are tidied for print', () => {
  const typed = ['Dr. SHEFALI  RAO', 'Dr.Shefali Rao', 'DR SHEFALI RAO', 'S.K. DAS', "MAYA D'SOUZA", 'Prof. Dr. Maya Sen', 'Mrinal Sen'];
  assert.deepEqual(typed.map(cleanName), ['Dr. Shefali Rao', 'Dr. Shefali Rao', 'Dr. Shefali Rao', 'S.K. Das', "Maya D'Souza", 'Prof. Dr. Maya Sen', 'Mrinal Sen']);
});

test('one subject code in B.A. and B.Sc. is told apart, and read from HallMap', () => {
  const e = (code: string, family: string, count: number) => ({ code, family, count });
  assert.deepEqual(subjectNames([e('MECO', '4Y B.A.', 19), e('MECO', '4Y B.Sc.', 1), e('MPHI', '3Y B.A.', 4)]), ['MECO B.A. (19)', 'MECO B.Sc. (01)', 'MPHI (04)']);
  assert.deepEqual(subjectNames([e('MECO', '4Y B.A.', 2), e('MECO', '3Y B.A.', 1)]), ['MECO 4Y B.A. (02)', 'MECO 3Y B.A. (01)']);
  assert.equal(parseSubjects('MPLS (18);  MECO B.Sc. (1); MECO Four Year B.A. (3); MN-2 (4);').length, 4);
});

test('real Excel dates, and CSV dates, are day first', () => {
  const ws = XLSX.utils.aoa_to_sheet([['Username', 'Name', new Date(Date.UTC(2026, 8, 5))], ['a@x.in', 'Asha Roy', 'Yes']]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'a');
  const xlsx = parseAvailabilityWorkbook(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer, 'x');
  assert.deepEqual([xlsx.dates, xlsx.teachers[0].name], [['05/09/2026'], 'Asha Roy']);
  const csv = new TextEncoder().encode('Name,05/09/2026\nAsha Roy,✓\n');
  const fromCsv = parseAvailabilityWorkbook(csv.buffer as ArrayBuffer, 'x');
  assert.deepEqual([fromCsv.dates, fromCsv.teachers[0].availability['05/09/2026']], [['05/09/2026'], 'yes']);
});

test('nobody on leave gets a duty or a backup day', () => {
  const teachers = [addLeave(teacher('A'), MON, TUE), teacher('B'), teacher('C')];
  const r = run({ teachers, sessions: [session(MON, 40), session(TUE, 40), session(THU, 20)] });
  const onLeave = r.assignments.filter((a) => a.teacherId === 'A').length;
  assert.ok(onLeave <= 1 && !r.backups.some((b) => b.date !== THU && b.teacherIds.includes('A')));
  assert.equal(r.staffing.problems.length, 0);
});

test('a leave period covers dates added later, and one day can be taken out of it', () => {
  let t = addLeave(teacher('A', { availability: {} }), '05/09/2026', '10/09/2026');
  assert.deepEqual([statusOn(t, MON), statusOn(t, '11/09/2026')], ['leave', 'unknown']);
  t = setDay(t, MON, 'yes');
  assert.deepEqual([statusOn(t, '06/09/2026'), statusOn(t, MON), statusOn(t, TUE)], ['leave', 'yes', 'leave']);
});

test('a duty given before the leave was entered is reported', () => {
  const s = session(MON, 20);
  const teachers = [addLeave(teacher('A'), MON, MON), teacher('B')];
  const assignments = [{ sessionId: s.id, roomId: '', teacherId: 'A', locked: true }];
  assert.ok(checkStaffing({ ...emptyState(), teachers, sessions: [s], assignments }).problems[0].includes('on leave'));
});

test('P-Day: last resort by default, never or ordinary on request', () => {
  const teachers = [teacher('A', { offDay: 'Monday' }), teacher('B')];
  const easy = run({ teachers, sessions: [session(MON, 20)], backupsPerDay: 0 });
  assert.equal(easy.assignments[0].teacherId, 'B');
  const tight = run({ teachers, sessions: [session(MON, 40)] });
  assert.equal(tight.report.shortfalls.length, 0);
  assert.ok(tight.report.notes.some((n) => n.includes('A: duty on own P-Day')));
  assert.equal(tight.staffing.offDayDuties.length, 1);
  const never = run({ teachers, sessions: [session(MON, 40)], offDayRule: 'never' });
  assert.deepEqual([never.assignments.length, never.report.shortfalls.length], [1, 1]);
  assert.equal(run({ teachers, sessions: [session(MON, 40)], offDayRule: 'ignore' }).assignments.length, 2);
});

test('a P-Day is given up only after rest between days is', () => {
  const teachers = [teacher('A', { offDay: 'Tuesday' }), teacher('B', { availability: { [MON]: 'yes', [TUE]: 'yes' } })];
  teachers[0].availability[MON] = 'no';
  const r = run({ teachers, sessions: [session(MON, 20), session(TUE, 20)] });
  assert.deepEqual(r.assignments.map((a) => a.teacherId), ['B', 'B']);
});

test('two sessions a day only when allowed', () => {
  const sessions = [session(MON, 20), session(MON, 20, 'Afternoon')];
  assert.equal(run({ teachers: [teacher('A')], sessions }).assignments.length, 1);
  assert.equal(run({ teachers: [teacher('A')], sessions, allowDoubleSession: true }).assignments.length, 2);
});

test('the backup number is honoured, and people on P-Day are asked last', () => {
  const teachers = [teacher('A', { offDay: 'Monday' }), teacher('B'), teacher('C'), teacher('D')];
  for (const n of [0, 1, 2]) {
    const { backups } = run({ teachers, sessions: [session(MON, 20)], backupsPerDay: n });
    assert.equal(backups[0].teacherIds.length, n);
    assert.ok(!backups[0].teacherIds.includes('A'));
  }
});

test('the same session listed twice is reported', () => {
  assert.ok(run({ teachers: [teacher('A'), teacher('B')], sessions: [session(MON, 20), session(MON, 20)] }).staffing.problems.length);
});

test('a new availability file keeps ids, leave, exclusions and people added by hand', () => {
  const now = [
    addLeave(teacher('Asha Roy', { id: 'keep', initials: 'ARoy', excluded: true, offDay: 'Friday' }), MON, MON),
    teacher('Hand Added', { source: 'manual', availability: {} }),
    teacher('Gone Now'),
  ];
  const { teachers, removed } = mergeTeachers(now, [teacher('Asha Roy', { id: 'new' }), teacher('New Person')], [MON]);
  assert.deepEqual(teachers.map((t) => t.name), ['Asha Roy', 'New Person', 'Hand Added']);
  assert.deepEqual([teachers[0].id, teachers[0].initials, teachers[0].excluded, teachers[0].offDay], ['keep', 'ARoy', true, 'Friday']);
  assert.equal(statusOn(teachers[0], MON), 'leave');
  assert.equal(statusOn(teachers[2], MON), 'yes');
  assert.deepEqual(removed.map((t) => t.name), ['Gone Now']);
});

test('a new summary keeps the course, times and rooms typed for a session', () => {
  const old = { ...session(MON, 20), courseLabel: 'MN-1', rooms: [{ id: 'r', roomNo: '101', strength: 20, subjects: [] }] };
  const { sessions } = mergeSessions([old, session(THU, 5)], [session(MON, 30)]);
  assert.deepEqual([sessions[0].id, sessions[0].courseLabel, sessions[0].rooms.length, sessions[0].totalCandidates], [old.id, 'MN-1', 1, 30]);
  assert.equal(sessions.length, 2);
});

test('rooms keep their id by number, and a repeated room sheet counts once', () => {
  const room = (id: string, roomNo: string, strength = 20) => ({ id, roomNo, strength, subjects: [] });
  const { rooms, conflicts } = mergeRooms([room('old', '101')], [room('a', '101'), room('b', '101'), room('c', '102'), room('d', '102', 9)]);
  assert.deepEqual([rooms.map((r) => r.id), conflicts], [['old', 'c'], ['102']]);
});

test('duties of a whole session move into its rooms, locked ones first', () => {
  const s = { ...session(MON, 60), rooms: [{ id: 'r1', roomNo: '1', strength: 40, subjects: [] }] };
  const duty = (teacherId: string, locked = false) => ({ sessionId: s.id, roomId: '', teacherId, locked });
  const moved = moveIntoRooms([duty('A'), duty('B'), duty('C', true)], [s]);
  assert.deepEqual(moved.map((a) => `${a.teacherId}${a.roomId}`), ['Cr1', 'Ar1']);
});

test('shared initials are a clash only while the roster cannot tell them apart', () => {
  const pair = [teacher('Asha Roy', { dept: 'Eco' }), teacher('Anil Ray')];
  assert.equal(initialsClashes(pair).length, 0);
  assert.equal(initialsClashes(pair.map((t) => ({ ...t, dept: '' }))).length, 1);
});

const SUMMARY = new URL('../test/fixtures-summary-lines.json', import.meta.url);
if (!existsSync(SUMMARY)) console.log('skip  real September 2024 calendar: its file is not on this computer');
else test('real September 2024 calendar: full, fair, and nobody on a P-Day', () => {
  const { sessions } = linesToSessions(JSON.parse(readFileSync(SUMMARY, 'utf8')) as string[]);
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dates = [...new Set(sessions.map((s) => s.date))];
  const teachers = Array.from({ length: 45 }, (_, i) =>
    teacher(`T${i}`, { offDay: days[i % 6], availability: Object.fromEntries(dates.map((d) => [d, 'yes' as const])) }));
  const state = { ...emptyState(), teachers, sessions };
  const r = solve(state, []);
  assert.equal(r.report.shortfalls.length, 0);
  const dateOf = new Map(sessions.map((s) => [s.id, s.date]));
  assert.ok(r.assignments.every((a) => weekdayOf(dateOf.get(a.sessionId)!) !== teachers.find((t) => t.id === a.teacherId)!.offDay));
  const duties = dutyTable({ ...state, assignments: r.assignments }).map((d) => d.duties);
  assert.ok(Math.max(...duties) - Math.min(...duties) <= 1);
});

console.log(failed ? `\n${failed} test(s) failed` : '\nAll tests passed');
process.exit(failed ? 1 : 0);
