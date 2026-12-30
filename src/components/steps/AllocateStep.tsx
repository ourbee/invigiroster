/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { useMemo } from 'react';
import { useStore } from '../../state/store';
import type { Session } from '../../types';
import { weekdayOf, sessionSortKey } from '../../types';
import { dutyTable, sessionDemand, solve } from '../../lib/solver';
import { checkStaffing, currentRoster } from '../../lib/staffing';
import { initialsDisplay } from '../../lib/exportDocx';

export function AllocateStep() {
  const { state, update } = useStore();
  const teacherById = useMemo(() => new Map(state.teachers.map((t) => [t.id, t])), [state.teachers]);
  const iniDisplay = useMemo(() => initialsDisplay(state.teachers), [state.teachers]);
  const sessions = useMemo(
    () =>
      [...state.sessions].sort((a, b) => sessionSortKey(a) - sessionSortKey(b)),
    [state.sessions],
  );

  const roster = useMemo(() => currentRoster(state), [state]);

  const runSolve = (keepLocked: boolean) => {
    const locked = keepLocked ? roster.assignments.filter((a) => a.locked) : [];
    const res = solve(state, locked);
    update({ assignments: res.assignments, backups: res.backups, report: res.report });
  };

  const removeAssignment = (sessionId: string, roomId: string, teacherId: string) =>
    update({
      assignments: state.assignments.filter(
        (a) => !(a.sessionId === sessionId && a.roomId === roomId && a.teacherId === teacherId),
      ),
    });

  const toggleLock = (sessionId: string, roomId: string, teacherId: string) =>
    update({
      assignments: state.assignments.map((a) =>
        a.sessionId === sessionId && a.roomId === roomId && a.teacherId === teacherId ? { ...a, locked: !a.locked } : a,
      ),
    });

  // Manual add — also how a backup gets promoted. Manual picks are locked so
  // a re-solve keeps them.
  const addAssignment = (s: Session, roomId: string, teacherId: string) => {
    if (!teacherId) return;
    update({
      assignments: [...state.assignments, { sessionId: s.id, roomId, teacherId, locked: true }],
      backups: state.backups.map((b) => (b.date === s.date ? { ...b, teacherIds: b.teacherIds.filter((id) => id !== teacherId) } : b)),
    });
  };

  const assignedIn = (sessionId: string) => new Set(roster.assignments.filter((a) => a.sessionId === sessionId).map((a) => a.teacherId));

  const candidatesFor = (s: Session) =>
    state.teachers.filter((t) => !t.excluded && t.availability[s.date] === 'yes' && !assignedIn(s.id).has(t.id));

  const table = useMemo(() => dutyTable(roster), [roster]);
  const staffing = useMemo(() => checkStaffing(roster), [roster]);
  const solved = roster.assignments.length > 0;
  // A solve that could place nobody still has a shortfall to report.
  const checked = solved || state.report !== null;
  const sessionsById = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);

  return (
    <>
      <div className="card">
        <h2>Allocate duties</h2>
        <p className="hint">
          Rules: never two sessions the same day (unless you allow it below) · consecutive calendar days avoided, used
          only when nobody rested is free · duties proportional to declared availability. Lock 🔒 an assignment to keep
          it through a re-solve; manual additions are locked automatically.
        </p>
        <div className="btn-row">
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
            <input
              type="checkbox"
              checked={state.allowDoubleSession}
              onChange={(e) => update({ allowDoubleSession: e.target.checked })}
            />
            Allow both sessions on one day (last resort — off by default)
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
            Backups per day
            <input
              type="number"
              min={2}
              max={9}
              value={state.backupsPerDay}
              onChange={(e) => update({ backupsPerDay: Math.max(2, parseInt(e.target.value, 10) || 2) })}
              style={{ width: 55, padding: '4px 6px', border: '1px solid var(--border)', borderRadius: 6 }}
            />
          </label>
          <span className="spacer" style={{ flex: 1 }} />
          {solved && (
            <button className="btn" onClick={() => runSolve(true)}>
              ↻ Re-solve (keep locked)
            </button>
          )}
          <button className="btn primary" onClick={() => runSolve(false)}>
            {solved ? 'Solve fresh' : 'Solve'}
          </button>
        </div>

        {checked && staffing.shortfalls.length > 0 && (
          <div className="alert error" style={{ marginTop: 10 }}>
            <strong>Shortfall — this roster is incomplete.</strong>
            <ul style={{ margin: '6px 0 0 18px' }}>
              {staffing.shortfalls.map((sf) => {
                const s = sessionsById.get(sf.sessionId);
                return (
                  <li key={sf.sessionId}>
                    {s ? `${s.date} (${s.session})` : sf.sessionId}: need {sf.needed}, filled {sf.got}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {solved && staffing.problems.length > 0 && (
          <div className="alert error" style={{ marginTop: 10 }}>
            <strong>Check these duties.</strong> Remove them below, or unlock them and re-solve.
            <ul style={{ margin: '6px 0 0 18px' }}>
              {staffing.problems.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </div>
        )}
        {solved && staffing.shortfalls.length === 0 && staffing.problems.length === 0 && (
          <div className="alert" style={{ marginTop: 10, background: 'var(--green-soft)', color: 'var(--green)' }}>
            All sessions fully staffed
          </div>
        )}
        {state.report && state.report.notes.length > 0 && (
          <>
            <p className="hint" style={{ margin: '10px 0 0' }}>Notes from the last solve (before any changes you made by hand):</p>
            {state.report.notes.map((n, i) => (
              <div key={i} className="alert warn" style={{ marginTop: 6 }}>
                {n}
              </div>
            ))}
          </>
        )}
      </div>

      {solved &&
        sessions.map((s) => {
          const demands = sessionDemand(s);
          const roomById = new Map(s.rooms.map((r) => [r.id, r]));
          return (
            <div className="card" key={s.id}>
              <h3>
                {s.date} ({weekdayOf(s.date)}) — {s.session}
                {s.courseLabel ? ` · ${s.courseLabel}` : ''}
                <span className="pill blue" style={{ marginLeft: 8 }}>
                  {s.totalCandidates} candidates
                </span>
              </h3>
              {demands.map((d) => {
                const room = roomById.get(d.roomId);
                const here = roster.assignments.filter((a) => a.sessionId === s.id && a.roomId === d.roomId);
                const short = d.count - here.length;
                return (
                  <div className="room-line" key={d.roomId || 'pool'}>
                    <div className="meta">
                      <strong>{room ? `Room ${room.roomNo || '（blank）'}` : 'Session pool'}</strong>
                      <br />
                      {room ? `${room.strength} students` : `${s.totalCandidates} students (no room split)`} ·{' '}
                      {d.count} needed
                      {room && room.subjects.length > 0 && (
                        <>
                          <br />
                          <span style={{ color: 'var(--muted)' }}>{room.subjects.join('; ')}</span>
                        </>
                      )}
                    </div>
                    <div style={{ flex: 1 }}>
                      {here.map((a) => {
                        const t = teacherById.get(a.teacherId);
                        return (
                          <span className={`duty-chip${a.locked ? ' locked' : ''}`} key={a.teacherId}>
                            <span title={t?.name}>{t?.name} ({iniDisplay.get(a.teacherId) ?? t?.initials})</span>
                            <button title={a.locked ? 'Unlock' : 'Lock (survives re-solve)'} onClick={() => toggleLock(s.id, d.roomId, a.teacherId)} style={{ color: 'inherit' }}>
                              {a.locked ? '🔒' : '🔓'}
                            </button>
                            <button title="Remove" onClick={() => removeAssignment(s.id, d.roomId, a.teacherId)}>✕</button>
                          </span>
                        );
                      })}
                      {short > 0 && <span className="pill red">{short} short</span>}
                      <select value="" onChange={(e) => addAssignment(s, d.roomId, e.target.value)} style={{ margin: 2, padding: '3px 6px', border: '1px solid var(--border)', borderRadius: 6, maxWidth: 220 }}>
                        <option value="">+ add / promote…</option>
                        {candidatesFor(s).map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                            {state.backups.find((b) => b.date === s.date)?.teacherIds.includes(t.id) ? ' (backup)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
              <p className="hint" style={{ marginTop: 8 }}>
                Backups for {s.date}:{' '}
                {(state.backups.find((b) => b.date === s.date)?.teacherIds ?? [])
                  .map((id) => `${teacherById.get(id)?.name ?? '?'} (${iniDisplay.get(id) ?? ''})`)
                  .join(', ') || '—'}
              </p>
            </div>
          );
        })}

      {solved && (
        <div className="card">
          <h3>Duty count — fairness at a glance</h3>
          <p className="hint">Sorted by duties. "Available days" is what each person declared; quota is proportional to it.</p>
          <div className="grid-scroll">
            <table className="data">
              <thead>
                <tr>
                  <th>Invigilator</th>
                  <th className="c">Available days</th>
                  <th className="c">Duties</th>
                  <th className="c">Backup days</th>
                </tr>
              </thead>
              <tbody>
                {table.map((row) => (
                  <tr key={row.teacher.id}>
                    <td>{row.teacher.name}</td>
                    <td className="c">{row.availableDays}</td>
                    <td className="c">
                      <strong>{row.duties}</strong>
                    </td>
                    <td className="c">{roster.backups.filter((b) => b.teacherIds.includes(row.teacher.id)).length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button className="btn" onClick={() => update({ step: 'calendar' })}>← Back</button>
            <button className="btn primary" onClick={() => update({ step: 'export' })} disabled={!solved}>
              Continue → Export
            </button>
          </div>
        </div>
      )}
      {!solved && (
        <div className="btn-row">
          <button className="btn" onClick={() => update({ step: 'calendar' })}>← Back</button>
        </div>
      )}
    </>
  );
}
