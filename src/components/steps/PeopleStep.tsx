/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { useMemo, useState } from 'react';
import { useStore } from '../../state/store';
import type { Availability, MasterRow, Teacher } from '../../types';
import { WEEKDAYS, dateSerial, weekdayOf } from '../../types';
import { addLeave, onOffDay, setDay, statusOn } from '../../lib/availability';
import { fromInputDate } from '../../lib/dates';
import { initialsClashes } from '../../lib/initials';
import { autoInitials, cleanName, normKey, uid } from '../../lib/normalize';
import { notOnList } from '../../lib/parseAvailability';

// People the roster cannot tell apart get one tint per group.
const CLASH_COLOURS = ['#fde3e3', '#e0ecfd', '#e2f6e4', '#fdf2d0', '#efe3fd', '#dcf5f2', '#fde3f3', '#eef2d5'];

const LOOK: Record<Availability, { mark: string; word: string; next: Availability }> = {
  yes: { mark: '✓', word: 'free', next: 'no' },
  no: { mark: '✗', word: 'not free', next: 'leave' },
  leave: { mark: 'L', word: 'on leave', next: 'yes' },
  unknown: { mark: '?', word: 'not answered', next: 'yes' },
};

type Filter = 'all' | 'offday' | 'unknown' | 'leave' | 'clash';

export function PeopleStep() {
  const { state, update } = useStore();
  const [newName, setNewName] = useState('');
  const [find, setFind] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  // The form's dates, plus any exam dates the form did not ask about.
  const sessionDates = useMemo(() => [...new Set(state.sessions.map((s) => s.date))], [state.sessions]);
  const dates = useMemo(
    () => [...new Set([...state.formDates, ...sessionDates])].sort((a, b) => dateSerial(a) - dateSerial(b)),
    [state.formDates, sessionDates],
  );
  const notAsked = sessionDates.filter((d) => !state.formDates.includes(d));

  const setTeacher = (id: string, change: (t: Teacher) => Teacher) =>
    update({ teachers: state.teachers.map((t) => (t.id === id ? change(t) : t)) });

  const addPeople = (rows: MasterRow[]) =>
    update({
      teachers: [
        ...state.teachers,
        ...rows.map((r): Teacher => ({
          id: uid('t'),
          name: r.name,
          normKey: normKey(r.name),
          initials: r.initials || autoInitials(r.name),
          dept: r.dept,
          offDay: r.offDay,
          availability: Object.fromEntries(dates.map((d) => [d, 'yes' as const])),
          source: 'manual',
          duplicatesDropped: 0,
          excluded: false,
        })),
      ],
    });
  const addByName = () => {
    const name = cleanName(newName);
    if (!name) return;
    addPeople([{ name, initials: '', dept: '', offDay: '' }]);
    setNewName('');
  };

  const active = state.teachers.filter((t) => !t.excluded);
  const skippedForm = useMemo(() => notOnList(state.teachers, state.masterRows), [state.teachers, state.masterRows]);
  const clashColour = useMemo(() => {
    const groups = initialsClashes(state.teachers.filter((t) => !t.excluded));
    return new Map(groups.flatMap((g, i) => g.map((t) => [t.id, CLASH_COLOURS[i % CLASH_COLOURS.length]] as const)));
  }, [state.teachers]);

  const has = (t: Teacher, status: Availability, days = dates) => days.some((d) => statusOn(t, d) === status);
  const freeOnOffDay = (t: Teacher) => dates.some((d) => onOffDay(t, d) && statusOn(t, d) === 'yes');
  const matches: Record<Filter, (t: Teacher) => boolean> = {
    all: () => true,
    offday: (t) => !t.excluded && freeOnOffDay(t),
    unknown: (t) => !t.excluded && has(t, 'unknown'),
    leave: (t) => has(t, 'leave') || Boolean(t.leaves?.length),
    clash: (t) => clashColour.has(t.id),
  };
  const count = (f: Filter) => state.teachers.filter(matches[f]).length;
  const filters: [Filter, string][] = [
    ['all', 'Everyone'],
    ['unknown', 'Not answered'],
    ['offday', 'Free on own P-Day'],
    ['leave', 'On leave'],
    ['clash', 'Same initials'],
  ];
  const shownFilter = count(filter) > 0 ? filter : 'all';
  const wanted = find.trim().toLowerCase();
  const shown = state.teachers.filter(
    (t) => matches[shownFilter](t) && (!wanted || `${t.name} ${t.initials} ${t.dept}`.toLowerCase().includes(wanted)),
  );
  const unansweredNew = active.filter((t) => has(t, 'unknown', notAsked)).length;

  return (
    <>
      <div className="card">
        <h2>
          Invigilators <span className="pill blue">{active.length} in the pool</span>
        </h2>
        <p className="hint">
          Click a day to change it: <b className="key yes">✓</b> free, <b className="key no">✗</b> not free,{' '}
          <b className="key leave">L</b> on leave, <b className="key unknown">?</b> not answered. An amber outline marks
          someone's own P-Day. Only ✓ days get duties.
        </p>

        {unansweredNew > 0 && (
          <div className="alert warn">
            The form did not ask about {notAsked.join(', ')}, so nobody can get duties there yet.{' '}
            <button
              className="btn small"
              onClick={() =>
                update({
                  teachers: state.teachers.map((t) =>
                    notAsked.reduce((x, d) => (statusOn(x, d) === 'unknown' ? setDay(x, d, 'yes') : x), t),
                  ),
                })
              }
            >
              Mark everyone free
            </button>
          </div>
        )}
        {clashColour.size > 0 && (
          <div className="alert warn">
            Some people share initials, so the roster cannot tell them apart (coloured rows). Change the initials or add
            departments.
          </div>
        )}
        {state.teachers.some((t) => t.duplicatesDropped > 0) && (
          <div className="alert warn">Some people filled the form more than once (marked ⟳). Their latest answer was used.</div>
        )}

        {state.teachers.length > 0 && (
          <div className="btn-row" style={{ marginBottom: 10 }}>
            <div className="radio-group">
              {filters.map(([f, label]) =>
                f === 'all' || count(f) > 0 ? (
                  <button key={f} className={shownFilter === f ? 'on' : ''} onClick={() => setFilter(f)}>
                    {label} {count(f)}
                  </button>
                ) : null,
              )}
            </div>
            <input
              className="find"
              type="text"
              aria-label="Find an invigilator"
              placeholder="Find a name…"
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
          </div>
        )}

        <div className="grid-scroll tall">
          <table className="data people">
            <thead>
              <tr>
                <th>Name</th>
                <th>Initials</th>
                <th>Department</th>
                <th>P-Day</th>
                {dates.map((d) => (
                  <th key={d} className="c" title={`${weekdayOf(d)}${sessionDates.includes(d) ? '' : ': no exam'}`}>
                    {d.slice(0, 5)}
                    <br />
                    <span style={{ fontWeight: 400 }}>
                      {weekdayOf(d).slice(0, 3)}
                      {state.sessions.length > 0 && !sessionDates.includes(d) ? ', no exam' : ''}
                    </span>
                  </th>
                ))}
                <th className="c">Include</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => (
                <tr
                  key={t.id}
                  className={t.excluded ? 'out' : ''}
                  style={clashColour.has(t.id) ? { backgroundColor: clashColour.get(t.id) } : undefined}
                >
                  <td className="name">
                    <input
                      className="cell-input"
                      aria-label="Name"
                      value={t.name}
                      onChange={(e) => setTeacher(t.id, (x) => ({ ...x, name: e.target.value }))}
                    />
                    {t.duplicatesDropped > 0 && <span title={`${t.duplicatesDropped} earlier answer(s) replaced`}>⟳</span>}
                  </td>
                  <td>
                    <input
                      className="cell-input"
                      style={{ width: 62 }}
                      aria-label={`Initials of ${t.name}`}
                      value={t.initials}
                      onChange={(e) => setTeacher(t.id, (x) => ({ ...x, initials: e.target.value }))}
                    />
                  </td>
                  <td>
                    <input
                      className="cell-input"
                      style={{ width: 172 }}
                      aria-label={`Department of ${t.name}`}
                      value={t.dept}
                      placeholder="—"
                      onChange={(e) => setTeacher(t.id, (x) => ({ ...x, dept: e.target.value }))}
                    />
                  </td>
                  <td>
                    <select
                      className="cell-input"
                      style={{ width: 112 }}
                      aria-label={`P-Day of ${t.name}`}
                      value={t.offDay}
                      onChange={(e) => setTeacher(t.id, (x) => ({ ...x, offDay: e.target.value }))}
                    >
                      <option value="">—</option>
                      {WEEKDAYS.map((w) => (
                        <option key={w}>{w}</option>
                      ))}
                    </select>
                  </td>
                  {dates.map((d) => {
                    const status = statusOn(t, d);
                    const own = onOffDay(t, d);
                    const label = `${t.name}, ${d}: ${LOOK[status].word}${own ? ' (own P-Day)' : ''}`;
                    return (
                      <td key={d} className={`avail-cell ${status}${own ? ' offday' : ''}`}>
                        <button
                          title={label}
                          aria-label={label}
                          onClick={() => setTeacher(t.id, (x) => setDay(x, d, LOOK[status].next))}
                        >
                          {LOOK[status].mark}
                        </button>
                      </td>
                    );
                  })}
                  <td className="c">
                    <input
                      type="checkbox"
                      aria-label={`Include ${t.name}`}
                      checked={!t.excluded}
                      onChange={(e) => setTeacher(t.id, (x) => ({ ...x, excluded: !e.target.checked }))}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {state.teachers.length === 0 && (
          <div className="alert warn">Nobody here yet. Upload the availability form, or add people below.</div>
        )}

        <div className="btn-row" style={{ marginTop: 12 }}>
          <input
            type="text"
            style={{ width: 260 }}
            aria-label="Name to add"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addByName()}
            placeholder="Add someone who is not listed…"
          />
          <button className="btn" onClick={addByName} disabled={!newName.trim()}>
            + Add
          </button>
          <span className="muted">Added people start as free on every date.</span>
        </div>
        {skippedForm.length > 0 && (
          <details className="fold" style={{ marginTop: 12 }}>
            <summary>{skippedForm.length} on the faculty list are not here (they did not fill the form)</summary>
            <div className="btn-row">
              {skippedForm.map((r) => (
                <button key={r.name} className="btn small" onClick={() => addPeople([r])}>
                  + {r.name}
                </button>
              ))}
              {skippedForm.length > 1 && (
                <button className="btn small primary" onClick={() => addPeople(skippedForm)}>
                  Add all
                </button>
              )}
            </div>
          </details>
        )}
      </div>

      {state.teachers.length > 0 && <LeaveCard />}
    </>
  );
}

function LeaveCard() {
  const { state, update } = useStore();
  const [who, setWho] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const byName = [...state.teachers].sort((a, b) => a.name.localeCompare(b.name));
  const periods = byName.flatMap((t) => (t.leaves ?? []).map((l) => ({ t, l })));
  const setTeacher = (id: string, change: (t: Teacher) => Teacher) =>
    update({ teachers: state.teachers.map((t) => (t.id === id ? change(t) : t)) });

  const add = () => {
    setTeacher(who, (t) => addLeave(t, fromInputDate(from), fromInputDate(to || from)));
    setWho('');
    setFrom('');
    setTo('');
  };

  return (
    <div className="card">
      <h2>Leave</h2>
      <p className="hint">For leave of several days. It also covers exam dates added later.</p>
      <div className="field-row">
        <label>
          Who
          <select value={who} onChange={(e) => setWho(e.target.value)} style={{ minWidth: 220 }}>
            <option value="">Choose…</option>
            {byName.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          From
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          To
          <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label>
          &nbsp;
          <button className="btn" onClick={add} disabled={!who || !from}>
            + Add leave
          </button>
        </label>
      </div>
      {periods.map(({ t, l }) => (
        <span key={`${t.id}${l.from}${l.to}`} className="duty-chip leave">
          {t.name}: {l.from === l.to ? l.from : `${l.from} to ${l.to}`}
          <button
            aria-label={`Remove this leave of ${t.name}`}
            title="Remove"
            onClick={() => setTeacher(t.id, (x) => ({ ...x, leaves: x.leaves?.filter((y) => y !== l) }))}
          >
            ✕
          </button>
        </span>
      ))}
    </div>
  );
}
