/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { useMemo, useState } from 'react';
import { saveAs } from 'file-saver';
import { useStore } from '../../state/store';
import { buildBackupsDocx, buildRosterDocx, buildSlipsDocx } from '../../lib/exportDocx';
import { checkStaffing, currentRoster } from '../../lib/staffing';
import { downloadBackupsXlsx, downloadDutySummaryXlsx } from '../../lib/exportXlsx';

export function ExportStep() {
  const { state, update } = useStore();
  // Documents are built from the roster as it stands, never from leftovers.
  const roster = useMemo(() => currentRoster(state), [state]);
  const [withBackups, setWithBackups] = useState(false);
  const [busy, setBusy] = useState('');
  const [failed, setFailed] = useState('');

  // signatures[0] is the mandatory OIC; the rest are JOICs (0…n, user-added).
  const sigs = state.signatures.length ? state.signatures : [{ name: '', role: 'OIC' }];
  const oic = sigs[0];
  const joics = sigs.slice(1);

  const setSig = (i: number, patch: Partial<{ name: string; role: string }>) =>
    update({ signatures: sigs.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const addJoic = () => update({ signatures: [...sigs, { name: '', role: 'JOIC' }] });
  const removeJoic = (i: number) => update({ signatures: sigs.filter((_, j) => j !== i) });

  const fileBase = `invigilation-roster${state.centre.code ? `-${state.centre.code}` : ''}`;

  const dl = async (kind: 'roster' | 'backups' | 'slips') => {
    setBusy('Building Word document…');
    setFailed('');
    try {
      if (kind === 'roster') {
        saveAs(await buildRosterDocx(roster, withBackups), `${fileBase}${withBackups ? '-with-backups' : ''}.docx`);
      } else if (kind === 'backups') {
        saveAs(await buildBackupsDocx(roster), `${fileBase}-backups.docx`);
      } else {
        saveAs(await buildSlipsDocx(roster), `${fileBase}-person-wise.docx`);
      }
    } catch (e) {
      setFailed(`That file could not be made: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy('');
    }
  };

  const staffing = checkStaffing(roster);
  const checked = roster.assignments.length > 0 || state.report !== null;
  const shortfall = checked && staffing.shortfalls.length > 0;
  const problems = checked && staffing.problems.length > 0;

  const hasDuties = roster.assignments.length > 0;
  const hasBackups = roster.backups.some((b) => b.teacherIds.length > 0);

  return (
    <>
      <div className="card">
        <h2>Export</h2>
        {!hasDuties && <div className="alert warn">No duties have been given yet. Go to the Allocate step first.</div>}
        {shortfall && <div className="alert error">Some sessions do not have enough people, so the roster will have gaps. See Allocate.</div>}
        {problems && (
          <div className="alert error">
            Some duties need checking: {staffing.problems.slice(0, 3).join(' ')}
            {staffing.problems.length > 3 ? ` And ${staffing.problems.length - 3} more.` : ''} See Allocate.
          </div>
        )}
        {hasDuties && !oic.name.trim() && (
          <div className="alert warn">The OIC's name is missing from the signature block below.</div>
        )}
        {failed && <div className="alert error">{failed}</div>}

        <h3>Duty roster</h3>
        <p className="hint">One page per session, in the college's format. Blank room numbers stay blank, to fill in by hand.</p>
        <div className="btn-row">
          <button className="btn primary" onClick={() => void dl('roster')} disabled={!!busy || state.sessions.length === 0}>
            ⬇ Duty roster (Word)
          </button>
          <label className="checkbox-line">
            <input type="checkbox" checked={withBackups} onChange={(e) => setWithBackups(e.target.checked)} />
            Print the backups on it too
          </label>
          {busy && <span className="progress-note">{busy}</span>}
        </div>

        <h3 style={{ marginTop: 20 }}>Other lists</h3>
        <div className="grid-scroll">
          <table className="data">
            <tbody>
              <tr>
                <td>
                  <strong>Each person's duties</strong>
                </td>
                <td>
                  <button className="link-btn" onClick={() => void dl('slips')} disabled={!!busy || !hasDuties}>⬇ Word</button>
                </td>
                <td>
                  <button className="link-btn" onClick={() => downloadDutySummaryXlsx(roster, fileBase)} disabled={!!busy || !hasDuties}>⬇ Excel (names × dates)</button>
                </td>
              </tr>
              <tr>
                <td>
                  <strong>Backups, day by day</strong>
                </td>
                <td>
                  <button className="link-btn" onClick={() => void dl('backups')} disabled={!!busy || !hasBackups}>⬇ Word</button>
                </td>
                <td>
                  <button className="link-btn" onClick={() => downloadBackupsXlsx(roster, fileBase)} disabled={!!busy || !hasBackups}>⬇ Excel (names × dates)</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>Signatures</h2>
        <p className="hint">Printed at the foot of the roster, with space for the Principal last.</p>
        {sigs.map((s, i) => (
          <div className="field-row" key={i}>
            <label>
              {i === 0 ? 'OIC (required)' : `JOIC${joics.length > 1 ? ` ${i}` : ''}`}
              <input value={s.name} onChange={(e) => setSig(i, { name: e.target.value })} placeholder="Name" style={{ width: 240 }} />
            </label>
            <label>
              Role as printed
              <input value={s.role} onChange={(e) => setSig(i, { role: e.target.value })} placeholder={i === 0 ? 'e.g. OIC SEM 2' : 'e.g. JOIC SEM 2'} />
            </label>
            {i > 0 && (
              <label>
                &nbsp;
                <button className="btn danger" onClick={() => removeJoic(i)}>Remove</button>
              </label>
            )}
          </div>
        ))}
        <button className="btn" onClick={addJoic}>+ Add a JOIC</button>
      </div>
    </>
  );
}
