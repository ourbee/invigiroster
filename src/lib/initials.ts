/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import type { Teacher } from '../types';

// What prints on the roster: initials, with the department added when two
// people share them.
export function initialsDisplay(teachers: Teacher[]): Map<string, string> {
  const key = (t: Teacher) => t.initials.trim().toUpperCase();
  const count = new Map<string, number>();
  for (const t of teachers) count.set(key(t), (count.get(key(t)) ?? 0) + 1);
  return new Map(
    teachers.map((t) => [t.id, (count.get(key(t)) ?? 0) > 1 && t.dept ? `${t.initials} (${t.dept})` : t.initials]),
  );
}

// People who would still look the same on the roster, group by group.
export function initialsClashes(teachers: Teacher[]): Teacher[][] {
  const shown = initialsDisplay(teachers);
  const groups = new Map<string, Teacher[]>();
  for (const t of teachers) {
    const key = (shown.get(t.id) ?? '').trim().toUpperCase();
    if (key) groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}
