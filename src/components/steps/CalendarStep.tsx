/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { useState } from 'react';
import { useStore } from '../../state/store';
import type { RoomGroup, Session, SessionName } from '../../types';
import { invigilatorsNeeded, weekdayOf, sessionSortKey } from '../../types';
import { uid } from '../../lib/normalize';

const SESSION_NAMES: SessionName[] = ['Morning', 'Afternoon', 'Evening'];

export function CalendarStep() {
  const { state, update } = useStore();
  const [newDate, setNewDate] = useState('');

  const sessions = [...state.sessions].sort(
    (a, b) => sessionSortKey(a) - sessionSortKey(b),
  );

  const setSession = (id: string, patch: Partial<Session>) =>
    update({ sessions: state.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)), report: null });

  const setRoom = (s: Session, roomId: string, patch: Partial<RoomGroup>) =>
    setSession(s.id, { rooms: s.rooms.map((r) => (r.id === roomId ? { ...r, ...patch } : r)) });

  const addSession = () => {
    const m = newDate.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    if (!m) return;
    const date = `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`;
    update({
      sessions: [
        ...state.sessions,
        {
          id: uid('s'),
          date,
          session: 'Morning',
          courseLabel: '',
          timing: '10 A.M. – 1 P.M.',
          reportingTime: '9:30 A.M.',
          subjects: [],
          totalCandidates: 0,
          rooms: [],
          roomsFromHallMap: false,
        },
      ],
      report: null,
    });
    setNewDate('');
  };

  // Manual-verification layer: subject-wise counts vs the entered total, and
  // room totals vs the session total, are all surfaced here.
  const warningsFor = (s: Session): string[] => {
    const w: string[] = [];
    const subjTotal = s.subjects.reduce((n, x) => n + x.count, 0);
    if (s.subjects.length && subjTotal !== s.totalCandidates) {
      w.push(`Subject-wise counts add to ${subjTotal}, but session total is ${s.totalCandidates}.`);
    }
    if (s.rooms.length) {
      const roomTotal = s.rooms.reduce((n, r) => n + r.strength, 0);
      if (roomTotal !== s.totalCandidates) {
        w.push(`Rooms add to ${roomTotal}, but session total is ${s.totalCandidates}.`);
      }
    }
    if (state.formDates.length && !state.formDates.includes(s.date)) {
      w.push('This date was not on the availability form — check the Invigilators grid for it.');
    }
    return w;
  };

  const demand = (s: Session) =>
    s.rooms.length
      ? s.rooms.reduce((n, r) => n + invigilatorsNeeded(r.strength), 0)
      : invigilatorsNeeded(s.totalCandidates || 0);

  return (
    <>
      <div className="card">
        <h2>Exam calendar — verify before allocating</h2>
        <p className="hint">
          This is the review gate: confirm each date, session, candidate count and (if HallMap data is loaded) room
          split. The <strong>Course</strong>, <strong>timing</strong> and <strong>reporting time</strong> fields print
          on the roster header. Without room data the app estimates invigilators as ⌈total ÷ 20⌉ and suggests a pool
          instead of room-wise duties.
        </p>

        {sessions.length === 0 && (
          <div className="alert warn">No sessions yet — upload a summary sheet / HallMap file, or add dates manually below.</div>
        )}

        {sessions.map((s) => (
          <div className="session-block" key={s.id}>
            <h3>
              {s.date} ({weekdayOf(s.date)}) — {s.session}
              <span className={`pill ${s.rooms.length ? 'green' : 'amber'}`}>
                {s.rooms.length ? `${s.rooms.length} rooms (HallMap)` : 'no room data — pool mode'}
              </span>
              <span className="pill blue">{demand(s)} invigilators needed</span>
              <span className="spacer" style={{ flex: 1 }} />
              <button
                className="btn small"
                onClick={() => {
                  if (confirm(`Remove ${s.date} ${s.session}?`))
                    update({
                      sessions: state.sessions.filter((x) => x.id !== s.id),
                      assignments: state.assignments.filter((a) => a.sessionId !== s.id),
                      report: null,
                    });
                }}
              >
                Remove
              </button>
            </h3>

            {warningsFor(s).map((w, i) => (
              <div key={i} className="alert warn">{w}</div>
            ))}

            <div className="field-row">
              <label>
                Date (dd/mm/yyyy)
                <input value={s.date} onChange={(e) => setSession(s.id, { date: e.target.value })} style={{ width: 110 }} />
              </label>
              <label>
                Session
                <select value={s.session} onChange={(e) => setSession(s.id, { session: e.target.value as SessionName })}>
                  {SESSION_NAMES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Course (header line)
                <input value={s.courseLabel} onChange={(e) => setSession(s.id, { courseLabel: e.target.value })} placeholder="MN-1 (MINOR)" style={{ width: 150 }} />
              </label>
              <label>
                Timing
                <input value={s.timing} onChange={(e) => setSession(s.id, { timing: e.target.value })} style={{ width: 140 }} />
              </label>
              <label>
                Reporting time
                <input value={s.reportingTime} onChange={(e) => setSession(s.id, { reportingTime: e.target.value })} style={{ width: 100 }} />
              </label>
              <label>
                Total candidates
                <input
                  type="number"
                  value={s.totalCandidates || ''}
                  onChange={(e) => setSession(s.id, { totalCandidates: parseInt(e.target.value, 10) || 0 })}
                  style={{ width: 90 }}
                />
              </label>
            </div>

            {s.subjects.length > 0 && (
              <p className="hint" style={{ marginBottom: 6 }}>
                Subjects (from summary sheet):{' '}
                {s.subjects.map((x) => `${x.code} ${x.family !== '?' ? `[${x.family}] ` : ''}(${x.count})`).join(', ')}
              </p>
            )}

            {s.rooms.map((r) => (
              <div className="room-line" key={r.id}>
                <div className="meta">
                  Room{' '}
                  <input value={r.roomNo} onChange={(e) => setRoom(s, r.id, { roomNo: e.target.value })} placeholder="(blank = fill by hand)" style={{ width: 130, padding: '3px 6px', border: '1px solid var(--border)', borderRadius: 6 }} />
                </div>
                <div className="meta">
                  Strength{' '}
                  <input
                    type="number"
                    value={r.strength || ''}
                    onChange={(e) => setRoom(s, r.id, { strength: parseInt(e.target.value, 10) || 0 })}
                    style={{ width: 70, padding: '3px 6px', border: '1px solid var(--border)', borderRadius: 6 }}
                  />{' '}
                  → <strong>{invigilatorsNeeded(r.strength)} invigilator(s)</strong>
                </div>
                <div className="meta" style={{ flex: 1 }}>
                  Subjects{' '}
                  <input
                    value={r.subjects.join('; ')}
                    onChange={(e) => setRoom(s, r.id, { subjects: e.target.value.split(';').map((x) => x.trim()).filter(Boolean) })}
                    placeholder="MPLS (08); MEGN (09)"
                    style={{ width: '75%', padding: '3px 6px', border: '1px solid var(--border)', borderRadius: 6 }}
                  />
                </div>
                <button className="btn small" onClick={() => setSession(s.id, { rooms: s.rooms.filter((x) => x.id !== r.id) })}>
                  ✕
                </button>
              </div>
            ))}
            <div className="btn-row" style={{ marginTop: 6 }}>
              <button
                className="btn small"
                onClick={() =>
                  setSession(s.id, { rooms: [...s.rooms, { id: uid('r'), roomNo: '', strength: 0, subjects: [] }] })
                }
              >
                + Add room group
              </button>
            </div>
          </div>
        ))}

        <div className="btn-row">
          <input
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addSession()}
            placeholder="Add session — date dd/mm/yyyy"
            style={{ padding: '7px 10px', border: '1px solid var(--border)', borderRadius: 8, font: 'inherit', width: 220 }}
          />
          <button className="btn" onClick={addSession} disabled={!/^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/.test(newDate)}>
            + Add session
          </button>
        </div>

        <div className="btn-row" style={{ marginTop: 10 }}>
          <button className="btn" onClick={() => update({ step: 'people' })}>← Back</button>
          <button className="btn primary" onClick={() => update({ step: 'allocate' })} disabled={sessions.length === 0}>
            Continue → Allocate
          </button>
        </div>
      </div>
    </>
  );
}
