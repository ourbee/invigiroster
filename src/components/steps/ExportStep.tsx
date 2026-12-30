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
    try {
      if (kind === 'roster') {
        saveAs(await buildRosterDocx(roster, withBackups), `${fileBase}${withBackups ? '-with-backups' : ''}.docx`);
      } else if (kind === 'backups') {
        saveAs(await buildBackupsDocx(roster), `${fileBase}-backups.docx`);
      } else {
        saveAs(await buildSlipsDocx(roster), `${fileBase}-person-wise.docx`);
      }
    } finally {
      setBusy('');
    }
  };

  const staffing = checkStaffing(roster);
  const checked = roster.assignments.length > 0 || state.report !== null;
  const shortfall = checked && staffing.shortfalls.length > 0;
  const problems = checked && staffing.problems.length > 0;

  return (
    <>
      <div className="card">
        <h2>Export</h2>
        {shortfall && (
          <div className="alert error">
            Some sessions are short-staffed, so the roster will have gaps. Go back to Allocate and fill them first.
          </div>
        )}
        {problems && (
          <div className="alert error">
            Some duties need checking: {staffing.problems.slice(0, 3).join(' ')}
            {staffing.problems.length > 3 ? ` And ${staffing.problems.length - 3} more.` : ''} See the Allocate step.
          </div>
        )}
        <p className="hint">
          The roster prints one page per date + session in the college's standard format. Room numbers left blank on
          the calendar step stay blank in the document for manual fill-in (in Word or on paper).
        </p>

        <h3>Signature block</h3>
        <p className="hint">
          One OIC is mandatory. Add as many JOICs as your college uses — none is fine too. The Principal's signature
          space is always added as the last column.
        </p>
        <div className="field-row">
          <label>
            OIC (required)
            <input value={oic.name} onChange={(e) => setSig(0, { name: e.target.value })} placeholder="Name" />
            <input value={oic.role} onChange={(e) => setSig(0, { role: e.target.value })} placeholder="Role (e.g. OIC SEM 2)" style={{ marginTop: 4 }} />
          </label>
          {joics.map((s, i) => (
            <label key={i}>
              JOIC {joics.length > 1 ? i + 1 : ''}
              <input value={s.name} onChange={(e) => setSig(i + 1, { name: e.target.value })} placeholder="Name" />
              <span style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                <input value={s.role} onChange={(e) => setSig(i + 1, { role: e.target.value })} placeholder="Role (e.g. JOIC SEM 2)" />
                <button className="btn small danger" title="Remove this JOIC" onClick={() => removeJoic(i + 1)}>✕</button>
              </span>
            </label>
          ))}
          <label>
            &nbsp;
            <button className="btn" onClick={addJoic}>＋ Add JOIC</button>
          </label>
        </div>

        <h3 style={{ marginTop: 14 }}>Duty roster</h3>
        <div className="btn-row">
          <div className="radio-group">
            <button className={!withBackups ? 'on' : ''} onClick={() => setWithBackups(false)}>
              Invigilators only
            </button>
            <button className={withBackups ? 'on' : ''} onClick={() => setWithBackups(true)}>
              Invigilators + backups
            </button>
          </div>
          <button className="btn primary" onClick={() => void dl('roster')} disabled={!!busy || state.sessions.length === 0}>
            ⬇ Duty roster (.docx)
          </button>
        </div>

        <h3 style={{ marginTop: 14 }}>Companion documents</h3>
        <p className="hint">
          The Excel versions are a name × exam-date grid: a ✓ on each duty day and a Total column at the end.
        </p>
        <div className="btn-row">
          <button className="btn" onClick={() => void dl('backups')} disabled={!!busy || roster.backups.length === 0}>
            ⬇ Backup list, day-wise (.docx)
          </button>
          <button className="btn" onClick={() => downloadBackupsXlsx(roster, fileBase)} disabled={!!busy || roster.backups.length === 0}>
            ⬇ Backup list (.xlsx)
          </button>
          <button className="btn" onClick={() => void dl('slips')} disabled={!!busy || roster.assignments.length === 0}>
            ⬇ Person-wise duty summary (.docx)
          </button>
          <button className="btn" onClick={() => downloadDutySummaryXlsx(roster, fileBase)} disabled={!!busy || roster.assignments.length === 0}>
            ⬇ Person-wise duty summary (.xlsx)
          </button>
          {busy && <span className="progress-note">{busy}</span>}
        </div>

        <div className="btn-row" style={{ marginTop: 12 }}>
          <button className="btn" onClick={() => update({ step: 'allocate' })}>← Back to Allocate</button>
        </div>
      </div>
    </>
  );
}
