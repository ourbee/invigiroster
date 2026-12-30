/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { invigilatorsNeeded } from '../types';
import type { Assignment, DateKey, DayBackup, RoomGroup, Session, SessionName, Teacher } from '../types';
import { initialsClashes } from './initials';
import { autoInitials, normKey, uid } from './normalize';

// Uploading a newer file updates what is there. People, sessions and rooms keep
// their identity, so duties already given (and locked) stay with them.

export function samePerson(t: Teacher, key: string): boolean {
  return t.normKey === key || normKey(t.name) === key;
}

export function mergeTeachers(
  current: Teacher[],
  uploaded: Teacher[],
  dates: DateKey[],
): { teachers: Teacher[]; removed: Teacher[] } {
  const left = [...current];
  const teachers = uploaded.map((u) => {
    const i = left.findIndex((t) => samePerson(t, u.normKey));
    if (i < 0) return u;
    const [old] = left.splice(i, 1);
    const availability = { ...old.availability, ...u.availability };
    for (const d of dates) if (old.availability[d] === 'leave') availability[d] = 'leave';
    return {
      ...u,
      id: old.id,
      name: old.name,
      initials: u.initials !== autoInitials(u.name) ? u.initials : old.initials || u.initials,
      dept: u.dept || old.dept,
      offDay: u.offDay || old.offDay,
      leaves: old.leaves,
      excluded: old.excluded,
      availability,
    };
  });
  // People added by hand are not in any form; a new date starts as free for them.
  const manual = left
    .filter((t) => t.source !== 'form')
    .map((t) => ({
      ...t,
      availability: { ...Object.fromEntries(dates.map((d) => [d, 'yes' as const])), ...t.availability },
    }));
  return { teachers: [...teachers, ...manual], removed: left.filter((t) => t.source === 'form') };
}

const sameSlot = (a: { date: DateKey; session: SessionName }, b: { date: DateKey; session: SessionName }) =>
  a.date === b.date && a.session === b.session;

// The summary decides dates, subjects and counts. What was typed or loaded for
// a session (course, times, rooms) stays.
export function mergeSessions(current: Session[], uploaded: Session[]): { sessions: Session[]; removed: Session[] } {
  const sessions = uploaded.map((u) => {
    const old = current.find((s) => sameSlot(s, u));
    return old ? { ...old, subjects: u.subjects, totalCandidates: u.totalCandidates } : u;
  });
  const others = current.filter((s) => !uploaded.some((u) => sameSlot(u, s)));
  return {
    sessions: [...sessions, ...others.filter((s) => s.subjects.length === 0)],
    removed: others.filter((s) => s.subjects.length > 0),
  };
}

const roomKey = (roomNo: string) => roomNo.trim().toLowerCase();

// Rooms keep their id by number. The same room sheet read twice (say from the
// Word and the PDF copy) is one room.
export function mergeRooms(current: RoomGroup[], uploaded: RoomGroup[]): { rooms: RoomGroup[]; conflicts: string[] } {
  const rooms: RoomGroup[] = [];
  const conflicts: string[] = [];
  for (const u of uploaded) {
    const key = roomKey(u.roomNo);
    const twin = key ? rooms.find((r) => roomKey(r.roomNo) === key) : undefined;
    if (twin) {
      if (twin.strength !== u.strength) conflicts.push(u.roomNo);
      continue;
    }
    const old = key ? current.find((r) => roomKey(r.roomNo) === key) : undefined;
    rooms.push({ ...u, id: old?.id ?? u.id });
  }
  return { rooms, conflicts };
}

// A session given out as a whole has just got its rooms: seat the same people
// in them, locked ones first, rather than drop their duties.
export function moveIntoRooms(assignments: Assignment[], sessions: Session[]): Assignment[] {
  return sessions.reduce((all, s) => {
    const whole = all.filter((a) => a.sessionId === s.id && a.roomId === '');
    if (!s.rooms.length || !whole.length) return all;
    const free = s.rooms.flatMap((r) => {
      const there = all.filter((a) => a.sessionId === s.id && a.roomId === r.id).length;
      return Array<string>(Math.max(0, invigilatorsNeeded(r.strength) - there)).fill(r.id);
    });
    const placed = [...whole]
      .sort((a, b) => Number(b.locked) - Number(a.locked))
      .slice(0, free.length)
      .map((a, i) => ({ ...a, roomId: free[i] }));
    return [...all.filter((a) => !whole.includes(a)), ...placed];
  }, assignments);
}

export function defaultTimes(session: SessionName): { timing: string; reportingTime: string } {
  if (session === 'Morning') return { timing: '10 A.M. – 1 P.M.', reportingTime: '9:30 A.M.' };
  if (session === 'Afternoon') return { timing: '2 P.M. – 5 P.M.', reportingTime: '1:30 P.M.' };
  return { timing: '', reportingTime: '' }; // no usual evening time: to be filled in
}

export const newSession = (date: DateKey, session: SessionName): Session => ({
  id: uid('s'),
  date,
  session,
  courseLabel: '',
  ...defaultTimes(session),
  subjects: [],
  totalCandidates: 0,
  rooms: [],
  roomsFromHallMap: false,
});

// Duties and backups that still point at a person on the list.
export function keepKnown(teachers: Teacher[], assignments: Assignment[], backups: DayBackup[]) {
  const ids = new Set(teachers.map((t) => t.id));
  return {
    assignments: assignments.filter((a) => ids.has(a.teacherId)),
    backups: backups.map((b) => ({ ...b, teacherIds: b.teacherIds.filter((id) => ids.has(id)) })),
  };
}

export function clashWarnings(teachers: Teacher[]): string[] {
  return initialsClashes(teachers).map(
    (group) =>
      `Initials "${group[0].initials}" are shared by ${group.map((t) => t.name).join(', ')}. Change the initials or add departments on the Invigilators step.`,
  );
}
