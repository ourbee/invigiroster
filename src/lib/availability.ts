/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import type { Availability, DateKey, LeaveRange, OffDayRule, Teacher } from '../types';
import { dateFromSerial, dateSerial, weekdayOf } from '../types';

const covers = (l: LeaveRange, date: DateKey) =>
  dateSerial(l.from) <= dateSerial(date) && dateSerial(date) <= dateSerial(l.to);

// What a teacher's day looks like: a leave period first, then the answer for
// that date. A date nobody has answered is 'unknown', and gets no duty.
export function statusOn(t: Teacher, date: DateKey): Availability {
  if (t.leaves?.some((l) => covers(l, date))) return 'leave';
  return t.availability[date] ?? 'unknown';
}

export const onOffDay = (t: Teacher, date: DateKey) => t.offDay !== '' && weekdayOf(date) === t.offDay;

// Days that count towards someone's fair share: a P-Day does not, unless P-Days
// are treated as ordinary days.
export const countsAsAvailable = (t: Teacher, date: DateKey, rule: OffDayRule) =>
  statusOn(t, date) === 'yes' && (rule === 'ignore' || !onOffDay(t, date));

export function addLeave(t: Teacher, from: DateKey, to: DateKey): Teacher {
  const [a, b] = dateSerial(from) <= dateSerial(to) ? [from, to] : [to, from];
  return { ...t, leaves: [...(t.leaves ?? []), { from: a, to: b }] };
}

// Set one date by hand. Inside a leave period, that day is taken out of it.
export function setDay(t: Teacher, date: DateKey, value: Availability): Teacher {
  const day = dateSerial(date);
  const leaves = (t.leaves ?? []).flatMap((l) => {
    if (!covers(l, date)) return [l];
    return [
      { from: l.from, to: dateFromSerial(day - 1) },
      { from: dateFromSerial(day + 1), to: l.to },
    ].filter((x) => dateSerial(x.from) <= dateSerial(x.to));
  });
  return { ...t, leaves, availability: { ...t.availability, [date]: value } };
}
