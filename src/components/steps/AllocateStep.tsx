/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { useMemo, useState } from 'react';
import { useStore } from '../../state/store';
import type { AppState, Assignment, OffDayRule, Session } from '../../types';
import { weekdayOf, sessionSortKey } from '../../types';
import { onOffDay, statusOn } from '../../lib/availability';
import { initialsDisplay } from '../../lib/initials';
import { dutyTable, sessionDemand, solve } from '../../lib/solver';
import { checkStaffing, currentRoster } from '../../lib/staffing';
import { FoldRow } from '../FoldRow';

type Duties = Pick<AppState, 'assignments' | 'backups' | 'report'>;

const OFF_DAY_RULES: [OffDayRule, string][] = [
  ['never', 'Never'],
  ['last', 'Only if nobody else is free'],
  ['ignore', 'Like any other day'],
];

export function AllocateStep() {
  const { state, update } = useStore();
  const [undo, setUndo] = useState<Duties[]>([]);
  const teacherById = useMemo(() => new Map(state.teachers.map((t) => [t.id, t])), [state.teachers]);
  const initials = useMemo(() => initialsDisplay(state.teachers), [state.teachers]);
  const sessions = useMemo(
    () => [...state.sessions].sort((a, b) => sessionSortKey(a) - sessionSortKey(b)),
    [state.sessions],
  );
  const roster = useMemo(() => currentRoster(state), [state]);
  const table = useMemo(() => dutyTable(roster), [roster]);
  const staffing = useMemo(() => checkStaffing(roster), [roster]);

  const change = (patch: Partial<Duties>) => {
    const { assignments, backups, report } = state;
    setUndo((u) => [...u.slice(-29), { assignments, backups, report }]);
    update(patch);
  };
  const undoLast = () => {
    const last = undo[undo.length - 1];
    if (!last) return;
    setUndo((u) => u.slice(0, -1));
    update(last);
  };

  const locked = roster.assignments.filter((a) => a.locked);
  const allocate = (keep: Assignment[]) => change(solve(state, keep));

  const isSame = (a: Assignment, b: Assignment) =>
    a.sessionId === b.sessionId && a.roomId === b.roomId && a.teacherId === b.teacherId;

  // Adding by hand is also how a backup is called in. It is locked, so
  // allocating again keeps it.
  const add = (s: Session, roomId: string, teacherId: string) =>
    change({
      assignments: [...state.assignments, { sessionId: s.id, roomId, teacherId, locked: true }],
      backups: state.backups.map((b) =>
        b.date === s.date ? { ...b, teacherIds: b.teacherIds.filter((id) => id !== teacherId) } : b,
      ),
    });

  const solved = roster.assignments.length > 0;
  // A run that could place nobody still has gaps to report.
  const checked = solved || state.report !== null;
  const ready = sessions.length > 0 && state.teachers.some((t) => !t.excluded);
  const allGood = solved && staffing.shortfalls.length === 0 && staffing.problems.length === 0;
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  const dateOf = (a: Assignment) => sessionById.get(a.sessionId)?.date ?? '';
  const backupsOn = (date: string) => roster.backups.find((b) => b.date === date)?.teacherIds ?? [];

  const optionsFor = (s: Session) => {
    const here = new Set(roster.assignments.filter((a) => a.sessionId === s.id).map((a) => a.teacherId));
    const thatDay = new Set(roster.assignments.filter((a) => dateOf(a) === s.date).map((a) => a.teacherId));
    return state.teachers
      .filter((t) => !t.excluded && statusOn(t, s.date) === 'yes' && !here.has(t.id))
      .map((t) => ({
        id: t.id,
        name: t.name,
        busy: thatDay.has(t.id),
        notes: [
          backupsOn(s.date).includes(t.id) && 'backup',
          thatDay.has(t.id) && 'has a duty that day',
          onOffDay(t, s.date) && 'P-Day',
        ].filter(Boolean),
      }))
      .sort((a, b) => Number(a.busy) - Number(b.busy) || a.name.localeCompare(b.name));
  };

  return (
    <>
      <div className="card">
        <h2>Allocate duties</h2>
        <p className="hint">
          Duties go only to people who are free, in proportion to the days they gave, and avoid consecutive days where
          possible.
        </p>

        <div className="btn-row" style={{ marginBottom: 10 }}>
          <span className="opt-label">Duty on own P-Day</span>
          <div className="radio-group">
            {OFF_DAY_RULES.map(([rule, label]) => (
              <button
                key={rule}
                className={state.offDayRule === rule ? 'on' : ''}
                aria-pressed={state.offDayRule === rule}
                onClick={() => update({ offDayRule: rule })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="btn-row" style={{ marginBottom: 14 }}>
          <label className="checkbox-line">
            <span className="opt-label">Backups per day</span>
            <input
              type="number"
              min={0}
              max={9}
              value={state.backupsPerDay}
              onChange={(e) => update({ backupsPerDay: Math.min(9, Math.max(0, parseInt(e.target.value, 10) || 0)) })}
              style={{ width: 64 }}
            />
          </label>
          <label className="checkbox-line">
            <input
              type="checkbox"
              checked={state.allowDoubleSession}
              onChange={(e) => update({ allowDoubleSession: e.target.checked })}
            />
            Allow two sessions a day if nobody else is free
          </label>
        </div>

        <div className="btn-row">
          <button className={`btn ${solved ? '' : 'primary'}`} disabled={!ready} onClick={() => allocate(locked)}>
            {solved ? '↻ Allocate again (locked duties stay)' : 'Allocate duties'}
          </button>
          {locked.length > 0 && (
            <button
              className="btn"
              onClick={() => {
                if (window.confirm(`Start afresh? ${locked.length} locked duties will be given out again too.`)) allocate([]);
              }}
            >
              Start afresh
            </button>
          )}
          {undo.length > 0 && (
            <button className="btn" onClick={undoLast}>
              ↶ Undo
            </button>
          )}
        </div>
        {!ready && (
          <div className="alert warn" style={{ marginTop: 12 }}>
            {state.teachers.length ? 'Add exam sessions on the Calendar step first.' : 'Add invigilators first.'}
          </div>
        )}

        <div style={{ marginTop: 14 }}>
          {allGood && (
            <div className="alert ok">
              All {roster.assignments.length} duties are filled
              {staffing.offDayDuties.length ? '.' : ', and nobody is on duty on their P-Day.'}
            </div>
          )}
          {checked && staffing.shortfalls.length > 0 && (
            <Listed
              kind="error"
              title="Not enough people. These sessions have gaps:"
              items={staffing.shortfalls.map((sf) => {
                const s = sessionById.get(sf.sessionId);
                return `${s ? `${s.date}, ${s.session.toLowerCase()}` : ''}: ${sf.got} of ${sf.needed} filled`;
              })}
            />
          )}
          {solved && staffing.problems.length > 0 && (
            <Listed kind="error" title="Check these. Fix them below, or unlock them and allocate again:" items={staffing.problems} />
          )}
          {solved && staffing.offDayDuties.length > 0 && state.offDayRule !== 'never' && (
            <Listed
              kind="warn"
              title={`${staffing.offDayDuties.length} ${staffing.offDayDuties.length === 1 ? 'duty falls' : 'duties fall'} on the person's own P-Day:`}
              items={staffing.offDayDuties}
            />
          )}
          {state.report && state.report.notes.length > 0 && (
            <details className="fold">
              <summary>Notes from the last allocation ({state.report.notes.length})</summary>
              <ul className="dash-list">
                {state.report.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>

      {solved && (
        <div className="card">
          <h2>Duties</h2>
          <p className="hint">
            Open a session to add, remove or lock 🔒 people. A locked duty stays when you allocate again.
          </p>
          {sessions.map((s) => {
            const demands = sessionDemand(s);
            const here = roster.assignments.filter((a) => a.sessionId === s.id);
            const want = demands.reduce((n, d) => n + d.count, 0);
            const short = staffing.shortfalls.find((x) => x.sessionId === s.id);
            const options = optionsFor(s);
            return (
              <FoldRow className="row" key={s.id} startOpen={Boolean(short)} summary={<>
                  <strong>{s.date}</strong>
                  <span>
                    {weekdayOf(s.date).slice(0, 3)}, {s.session.toLowerCase()}
                  </span>
                  <span className={`pill ${short ? 'red' : 'green'}`}>
                    {short ? `${short.got} of ${want}` : `${here.length} on duty`}
                  </span>
                  <span className="names">
                    {here.map((a) => initials.get(a.teacherId) ?? teacherById.get(a.teacherId)?.initials ?? '?').join(', ')}
                  </span>
                </>}>
                {demands.map((d) => {
                  const room = s.rooms.find((r) => r.id === d.roomId);
                  const inRoom = here.filter((a) => a.roomId === d.roomId);
                  return (
                    <div className="room-line" key={d.roomId || 'pool'}>
                      <div className="meta">
                        <strong>{room ? `Room ${room.roomNo || '(blank)'}` : 'Whole session'}</strong>
                        <span className="muted">
                          {room ? room.strength : s.totalCandidates} students, {d.count} needed
                        </span>
                        {room && room.subjects.length > 0 && <span className="muted">{room.subjects.join('; ')}</span>}
                      </div>
                      <div style={{ flex: 1, minWidth: 220 }}>
                        {inRoom.map((a) => {
                          const t = teacherById.get(a.teacherId);
                          return (
                            <span className={`duty-chip${a.locked ? ' locked' : ''}`} key={a.teacherId}>
                              {t?.name ?? 'No longer listed'} ({initials.get(a.teacherId) ?? '?'})
                              {t && onOffDay(t, s.date) && <em>P-Day</em>}
                              <button
                                title={a.locked ? 'Unlock' : 'Lock: keep when allocating again'}
                                aria-label={`${a.locked ? 'Unlock' : 'Lock'} ${t?.name ?? ''}`}
                                onClick={() =>
                                  change({
                                    assignments: state.assignments.map((x) => (isSame(x, a) ? { ...x, locked: !x.locked } : x)),
                                  })
                                }
                              >
                                {a.locked ? '🔒' : '🔓'}
                              </button>
                              <button
                                title="Remove"
                                aria-label={`Remove ${t?.name ?? ''}`}
                                onClick={() => change({ assignments: state.assignments.filter((x) => !isSame(x, a)) })}
                              >
                                ✕
                              </button>
                            </span>
                          );
                        })}
                        {inRoom.length < d.count && <span className="pill red">{d.count - inRoom.length} short</span>}
                        <select
                          className="add-duty"
                          aria-label="Add someone"
                          value=""
                          onChange={(e) => e.target.value && add(s, d.roomId, e.target.value)}
                        >
                          <option value="">+ Add someone…</option>
                          {options.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name}
                              {o.notes.length ? ` (${o.notes.join(', ')})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
                <p className="muted" style={{ marginTop: 8 }}>
                  Backups that day: {backupsOn(s.date).map((id) => teacherById.get(id)?.name ?? '?').join(', ') || 'none'}
                </p>
              </FoldRow>
            );
          })}
        </div>
      )}

      {solved && (
        <div className="card">
          <h2>How evenly duties are shared</h2>
          <p className="hint">
            {state.offDayRule === 'ignore'
              ? 'People who are free on more exam days get more duties.'
              : 'People who are free on more exam days get more duties. P-Days are not counted as free days.'}
          </p>
          <div className="grid-scroll tall">
            <table className="data">
              <thead>
                <tr>
                  <th>Invigilator</th>
                  <th className="c">Free days</th>
                  <th className="c">Duties</th>
                  <th className="c">On P-Day</th>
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
                    <td className="c">{row.offDayDuties || ''}</td>
                    <td className="c">{roster.backups.filter((b) => b.teacherIds.includes(row.teacher.id)).length || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

function Listed({ kind, title, items }: { kind: 'error' | 'warn'; title: string; items: string[] }) {
  return (
    <div className={`alert ${kind}`}>
      <strong>{title}</strong>
      <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
        {items.slice(0, 8).map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
      {items.length > 8 && (
        <details>
          <summary>{items.length - 8} more</summary>
          <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
            {items.slice(8).map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
