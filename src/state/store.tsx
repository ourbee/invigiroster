/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AppState } from '../types';
import { emptyState } from '../types';
import { cleanName } from '../lib/normalize';

const STORAGE_KEY = 'invigiroster-state-v1';

// Names saved by earlier versions are tidied too.
function restored(saved: Partial<AppState>): AppState {
  const s = { ...emptyState(), ...saved };
  return { ...s, teachers: s.teachers.map((t) => ({ ...t, name: cleanName(t.name) })) };
}

export const backupJson = (state: AppState) =>
  JSON.stringify({ app: 'invigiroster', exportedAt: new Date().toISOString(), state }, null, 2);

// Null when the file is not an InvigiRoster backup.
export function readBackup(text: string): AppState | null {
  try {
    const file = JSON.parse(text) as { app?: string; state?: Partial<AppState> };
    const s = file.state;
    if (file.app !== 'invigiroster' || !s) return null;
    const lists = [s.teachers, s.sessions, s.assignments, s.backups, s.signatures, s.formDates, s.masterRows];
    return lists.every(Array.isArray) && s.centre ? restored(s) : null;
  } catch {
    return null;
  }
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    return restored(JSON.parse(raw) as Partial<AppState>);
  } catch {
    return emptyState();
  }
}

interface Store {
  state: AppState;
  update: (patch: Partial<AppState>) => void;
  // The state as it is now, for work that continues after reading a file.
  latest: () => AppState;
  replace: (state: AppState) => void;
  reset: () => void;
  saveFailed: boolean;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(load);

  const [saveFailed, setSaveFailed] = useState(false);
  const current = useRef(state);
  const latest = useCallback(() => current.current, []);

  useEffect(() => {
    current.current = state;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        setSaveFailed(false);
      } catch {
        setSaveFailed(true); // storage full or unavailable; the app still works
      }
    }, 200);
    return () => clearTimeout(t);
  }, [state]);

  const store = useMemo<Store>(
    () => ({
      state,
      update: (patch) => setState((s) => ({ ...s, ...patch })),
      latest,
      replace: setState,
      reset: () => setState(emptyState()),
      saveFailed,
    }),
    [state, latest, saveFailed],
  );

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside provider');
  return s;
}
