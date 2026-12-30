/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { useState } from 'react';
import { useStore } from '../../state/store';
import type { RoomGroup, Session, SessionName } from '../../types';
import { invigilatorsNeeded, weekdayOf, sessionSortKey } from '../../types';
import { fromInputDate, toInputDate } from '../../lib/dates';
import { defaultTimes, newSession } from '../../lib/merge';
import { uid } from '../../lib/normalize';
import { sessionDemand } from '../../lib/solver';
import { calendarProblems } from '../../lib/staffing';
import { FoldRow } from '../FoldRow';

const SESSION_NAMES: SessionName[] = ['Morning', 'Afternoon', 'Evening'];

export function CalendarStep() {
  const { state, update } = useStore();
  const [newDate, setNewDate] = useState('');
  const [newPart, setNewPart] = useState<SessionName | ''>('');
  const [openId, setOpenId] = useState('');

  const sessions = [...state.sessions].sort((a, b) => sessionSortKey(a) - sessionSortKey(b));

  const setSession = (id: string, patch: Partial<Session>) =>
    update({ sessions: state.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)), report: null });

  // The first session of the day still free on that date.
  const addDate = fromInputDate(newDate);
  const taken = new Set(state.sessions.filter((s) => s.date === addDate).map((s) => s.session));
  const part = newPart || (SESSION_NAMES.find((n) => !taken.has(n)) ?? 'Morning');
  const addSession = () => {
    const s = newSession(addDate, part);
    update({ sessions: [...state.sessions, s], report: null });
    setOpenId(s.id);
    setNewDate('');
    setNewPart('');
  };

  const removeSession = (s: Session) => {
    if (!window.confirm(`Remove ${s.date} ${s.session.toLowerCase()} and its duties?`)) return;
    update({
      sessions: state.sessions.filter((x) => x.id !== s.id),
      assignments: state.assignments.filter((a) => a.sessionId !== s.id),
      report: null,
    });
  };

  const total = sessions.reduce((n, s) => n + needed(s), 0);

  return (
    <div className="card">
      <h2>Exam calendar</h2>
      <p className="hint">
        Check the dates and the number of candidates. Open a session to change it, or to fill in the course and times
        printed on the roster.
      </p>

      {sessions.length === 0 && (
        <div className="alert warn">No sessions yet. Upload the exam summary or HallMap rooms, or add dates below.</div>
      )}
      {calendarProblems(state.sessions).map((p) => (
        <div key={p} className="alert error">{p}</div>
      ))}

      {sessions.map((s) => (
        <SessionRow
          key={s.id}
          session={s}
          startOpen={s.id === openId}
          asked={!state.formDates.length || state.formDates.includes(s.date)}
          onChange={(patch) => setSession(s.id, patch)}
          onRemove={() => removeSession(s)}
        />
      ))}
      {sessions.length > 0 && (
        <p className="muted" style={{ margin: '12px 0' }}>
          {sessions.length} sessions on {new Set(sessions.map((s) => s.date)).size} days, {total} duties in all.
        </p>
      )}

      <div className="field-row" style={{ marginTop: 16 }}>
        <label>
          Add a session
          <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
        </label>
        <label>
          &nbsp;
          <select aria-label="Session" value={part} onChange={(e) => setNewPart(e.target.value as SessionName)}>
            {SESSION_NAMES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          &nbsp;
          <button className="btn" onClick={addSession} disabled={!addDate}>
            + Add
          </button>
        </label>
      </div>
    </div>
  );
}

const needed = (s: Session) => sessionDemand(s).reduce((n, d) => n + d.count, 0);

function SessionRow({
  session: s,
  startOpen,
  asked,
  onChange,
  onRemove,
}: {
  session: Session;
  startOpen: boolean;
  asked: boolean;
  onChange: (patch: Partial<Session>) => void;
  onRemove: () => void;
}) {
  const setRoom = (roomId: string, patch: Partial<RoomGroup>) =>
    onChange({ rooms: s.rooms.map((r) => (r.id === roomId ? { ...r, ...patch } : r)) });

  // A new part of the day brings its usual times, unless they were typed in.
  const setPart = (session: SessionName) => {
    const usual = defaultTimes(s.session);
    const untouched = s.timing === usual.timing && s.reportingTime === usual.reportingTime;
    onChange({ session, ...(untouched ? defaultTimes(session) : {}) });
  };

  const subjectTotal = s.subjects.reduce((n, x) => n + x.count, 0);
  const roomTotal = s.rooms.reduce((n, r) => n + r.strength, 0);
  const toCheck = [
    !s.totalCandidates && !roomTotal && 'No number of candidates yet; one invigilator is assumed.',
    s.subjects.length > 0 &&
      subjectTotal !== s.totalCandidates &&
      `The subjects add up to ${subjectTotal}, but the total is ${s.totalCandidates}.`,
    s.rooms.length > 0 &&
      roomTotal !== s.totalCandidates &&
      `The rooms add up to ${roomTotal}, but the total is ${s.totalCandidates}.`,
    !asked && 'The availability form did not ask about this date. Check who is free on the Invigilators step.',
  ].filter((x): x is string => Boolean(x));

  return (
    <FoldRow className="row" startOpen={startOpen} summary={<>
        <strong>{s.date || 'No date'}</strong>
        <span>
          {weekdayOf(s.date).slice(0, 3)}, {s.session.toLowerCase()}
        </span>
        {s.courseLabel && <span className="muted">{s.courseLabel}</span>}
        {toCheck.length > 0 && <span className="pill amber">Check</span>}
        <span className="end">
          {s.totalCandidates} candidates{s.rooms.length ? `, ${s.rooms.length} rooms` : ''} → {needed(s)} invigilator
          {needed(s) === 1 ? '' : 's'}
        </span>
      </>}>

      {toCheck.map((w) => (
        <div key={w} className="alert warn">{w}</div>
      ))}

      <div className="field-row">
        <label>
          Date
          <input type="date" value={toInputDate(s.date)} onChange={(e) => onChange({ date: fromInputDate(e.target.value) })} />
        </label>
        <label>
          Session
          <select value={s.session} onChange={(e) => setPart(e.target.value as SessionName)}>
            {SESSION_NAMES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Candidates
          <input
            type="number"
            min={0}
            value={s.totalCandidates || ''}
            onChange={(e) => onChange({ totalCandidates: parseInt(e.target.value, 10) || 0 })}
            style={{ width: 90 }}
          />
        </label>
        <label>
          Course
          <input value={s.courseLabel} onChange={(e) => onChange({ courseLabel: e.target.value })} placeholder="MN-1 (MINOR)" style={{ width: 150 }} />
        </label>
        <label>
          Exam time
          <input value={s.timing} onChange={(e) => onChange({ timing: e.target.value })} style={{ width: 150 }} />
        </label>
        <label>
          Reporting time
          <input value={s.reportingTime} onChange={(e) => onChange({ reportingTime: e.target.value })} style={{ width: 105 }} />
        </label>
      </div>

      {s.subjects.length > 0 && (
        <p className="hint" style={{ marginBottom: 8 }}>
          {s.subjects.map((x) => `${x.code}${x.family !== '?' ? ` ${x.family}` : ''} (${x.count})`).join(', ')}
        </p>
      )}

      {s.rooms.length > 0 ? (
        <div className="grid-scroll">
          <table className="data">
            <thead>
              <tr>
                <th>Room</th>
                <th>Students</th>
                <th>Subjects</th>
                <th>Invigilators</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {s.rooms.map((r) => (
                <tr key={r.id}>
                  <td>
                    <input className="cell-input" style={{ width: 100 }} aria-label="Room" value={r.roomNo} placeholder="blank" onChange={(e) => setRoom(r.id, { roomNo: e.target.value })} />
                  </td>
                  <td>
                    <input className="cell-input" style={{ width: 70 }} aria-label="Students" type="number" min={0} value={r.strength || ''} onChange={(e) => setRoom(r.id, { strength: parseInt(e.target.value, 10) || 0 })} />
                  </td>
                  <td style={{ width: '60%' }}>
                    <SubjectsInput room={r} onChange={(subjects) => setRoom(r.id, { subjects })} />
                  </td>
                  <td>{invigilatorsNeeded(r.strength)}</td>
                  <td>
                    <button className="btn small danger" aria-label={`Remove room ${r.roomNo}`} onClick={() => onChange({ rooms: s.rooms.filter((x) => x.id !== r.id) })}>
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">No rooms: duties are given for the session as a whole.</p>
      )}
      <div className="btn-row" style={{ marginTop: 8 }}>
        <button
          className="btn small"
          onClick={() => onChange({ rooms: [...s.rooms, { id: uid('r'), roomNo: '', strength: 0, subjects: [] }] })}
        >
          + Add a room
        </button>
        <button className="btn small danger" onClick={onRemove}>
          Remove this session
        </button>
      </div>
    </FoldRow>
  );
}

// Split into subjects only once typing is done, so a ";" can be typed.
function SubjectsInput({ room, onChange }: { room: RoomGroup; onChange: (subjects: string[]) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      className="cell-input"
      aria-label="Subjects"
      placeholder="MPLS (08); MEGN (09)"
      value={text ?? room.subjects.join('; ')}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text !== null) onChange(text.split(';').map((x) => x.trim()).filter(Boolean));
        setText(null);
      }}
    />
  );
}
