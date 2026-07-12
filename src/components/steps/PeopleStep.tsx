import { useMemo, useState } from 'react';
import { useStore } from '../../state/store';
import type { Teacher } from '../../types';
import { WEEKDAYS, weekdayOf } from '../../types';
import { autoInitials, cleanName, normKey, uid } from '../../lib/normalize';

export function PeopleStep() {
  const { state, update } = useStore();
  const [newName, setNewName] = useState('');

  // Grid columns: the form's date columns, plus any exam dates missing from
  // the form (reconciliation — those get flagged).
  const sessionDates = useMemo(() => [...new Set(state.sessions.map((s) => s.date))], [state.sessions]);
  const dates = useMemo(() => {
    const all = [...state.formDates];
    for (const d of sessionDates) if (!all.includes(d)) all.push(d);
    return all;
  }, [state.formDates, sessionDates]);
  const datesNotInForm = sessionDates.filter((d) => !state.formDates.includes(d));

  const setTeacher = (id: string, patch: Partial<Teacher>) =>
    update({ teachers: state.teachers.map((t) => (t.id === id ? { ...t, ...patch } : t)) });

  const toggleAvail = (t: Teacher, d: string) => {
    const cur = t.availability[d];
    setTeacher(t.id, { availability: { ...t.availability, [d]: cur === 'yes' ? 'no' : 'yes' } });
  };

  const addTeacher = () => {
    const name = cleanName(newName);
    if (!name) return;
    const availability: Teacher['availability'] = {};
    for (const d of dates) availability[d] = 'yes';
    update({
      teachers: [
        ...state.teachers,
        {
          id: uid('t'),
          name,
          normKey: normKey(name),
          initials: autoInitials(name),
          dept: '',
          offDay: '',
          availability,
          source: 'manual',
          duplicatesDropped: 0,
          excluded: false,
        },
      ],
    });
    setNewName('');
  };

  // Off-day cross-check (kept deliberately: catches "mistakenly marked
  // available on own off day"). Warning only — never auto-overridden.
  const offDayConflicts = state.teachers.filter(
    (t) => !t.excluded && t.offDay && dates.some((d) => weekdayOf(d) === t.offDay && t.availability[d] === 'yes'),
  );

  const active = state.teachers.filter((t) => !t.excluded);

  return (
    <>
      <div className="card">
        <h2>Invigilators &amp; availability</h2>
        <p className="hint">
          Click any availability cell to flip it. <strong>Off day</strong> is a cross-check only: cells on a teacher's
          own off day get an amber outline if marked available — fix or ignore as appropriate, nothing changes
          automatically. Exclude someone to keep them out of the duty pool without deleting them.
        </p>

        {state.teachers.some((t) => t.duplicatesDropped > 0) && (
          <div className="alert warn">
            Duplicate form submissions were resolved by keeping the latest response (rows marked ⟳). Verify those rows.
          </div>
        )}
        {datesNotInForm.length > 0 && (
          <div className="alert warn">
            Exam date(s) {datesNotInForm.join(', ')} were not in the availability form — everyone defaults to
            unavailable there until you mark them, so review those columns.
          </div>
        )}
        {offDayConflicts.length > 0 && (
          <div className="alert warn">
            Available on their own off day: {offDayConflicts.map((t) => t.name).join(', ')} — check whether that is
            intended.
          </div>
        )}

        <div className="grid-scroll">
          <table className="data">
            <thead>
              <tr>
                <th>Name</th>
                <th>Initials</th>
                <th>Dept</th>
                <th>Off day</th>
                {dates.map((d) => (
                  <th key={d} className="c" title={weekdayOf(d)}>
                    {d.slice(0, 5)}
                    <br />
                    <span style={{ fontWeight: 400 }}>{weekdayOf(d).slice(0, 3)}</span>
                    {sessionDates.includes(d) ? '' : ' ·'}
                  </th>
                ))}
                <th className="c">In pool</th>
              </tr>
            </thead>
            <tbody>
              {state.teachers.map((t) => (
                <tr key={t.id} style={t.excluded ? { opacity: 0.45 } : undefined}>
                  <td>
                    <input className="cell-input" value={t.name} onChange={(e) => setTeacher(t.id, { name: e.target.value })} />
                    {t.duplicatesDropped > 0 && <span title={`${t.duplicatesDropped} earlier submission(s) replaced`}> ⟳</span>}
                  </td>
                  <td style={{ width: 70 }}>
                    <input className="cell-input" value={t.initials} onChange={(e) => setTeacher(t.id, { initials: e.target.value })} />
                  </td>
                  <td style={{ width: 90 }}>
                    <input className="cell-input" value={t.dept} onChange={(e) => setTeacher(t.id, { dept: e.target.value })} placeholder="—" />
                  </td>
                  <td style={{ width: 100 }}>
                    <select value={t.offDay} onChange={(e) => setTeacher(t.id, { offDay: e.target.value })} style={{ border: 'none', background: 'transparent', font: 'inherit', width: '100%' }}>
                      <option value="">—</option>
                      {WEEKDAYS.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </td>
                  {dates.map((d) => {
                    const v = t.availability[d] ?? 'no';
                    const isOffDay = t.offDay && weekdayOf(d) === t.offDay;
                    return (
                      <td
                        key={d}
                        className={`avail-cell ${v === 'yes' ? 'yes' : 'no'}${isOffDay && v === 'yes' ? ' offday' : ''}`}
                        onClick={() => toggleAvail(t, d)}
                        title={isOffDay ? `${t.offDay} is ${t.name}'s off day` : ''}
                      >
                        {v === 'yes' ? '✓' : '✗'}
                      </td>
                    );
                  })}
                  <td className="c">
                    <input type="checkbox" checked={!t.excluded} onChange={(e) => setTeacher(t.id, { excluded: !e.target.checked })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="btn-row" style={{ marginTop: 12 }}>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addTeacher()}
            placeholder="Add someone who didn't fill the form…"
            style={{ padding: '7px 10px', border: '1px solid var(--border)', borderRadius: 8, font: 'inherit', minWidth: 260 }}
          />
          <button className="btn" onClick={addTeacher} disabled={!newName.trim()}>
            + Add invigilator
          </button>
          <span className="spacer" style={{ flex: 1 }} />
          <span className="pill blue">{active.length} in duty pool</span>
        </div>
        <p className="hint" style={{ marginTop: 8 }}>
          No master list? Scan this list once: <em>is anyone missing who should share duties?</em> Add them above —
          newly added people start as available everywhere, so untick their busy days.
        </p>
        <div className="btn-row">
          <button className="btn" onClick={() => update({ step: 'upload' })}>← Back</button>
          <button className="btn primary" onClick={() => update({ step: 'calendar' })} disabled={active.length === 0}>
            Continue → Exam calendar
          </button>
        </div>
      </div>
    </>
  );
}
