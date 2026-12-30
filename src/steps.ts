/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import type { AppState, StepId } from './types';
import { STEP_ORDER } from './types';

export const STEPS: Record<StepId, { label: string; sub: string; done: (s: AppState) => boolean }> = {
  dashboard: { label: 'Start', sub: 'Overview', done: () => true },
  upload: { label: 'Upload', sub: 'Lists and dates', done: (s) => s.teachers.length > 0 },
  people: { label: 'Invigilators', sub: 'Leave and P-Days', done: (s) => s.teachers.some((t) => !t.excluded) },
  calendar: { label: 'Calendar', sub: 'Exam sessions', done: (s) => s.sessions.length > 0 },
  allocate: { label: 'Allocate', sub: 'Give out duties', done: (s) => s.assignments.length > 0 },
  export: { label: 'Export', sub: 'Word and Excel', done: () => false },
};

export const nextStep = (s: AppState): StepId => STEP_ORDER.find((id) => !STEPS[id].done(s)) ?? 'export';
