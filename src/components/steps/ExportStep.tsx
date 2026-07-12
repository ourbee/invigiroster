import { useState } from 'react';
import { saveAs } from 'file-saver';
import { useStore } from '../../state/store';
import { buildBackupsDocx, buildRosterDocx, buildSlipsDocx } from '../../lib/exportDocx';

export function ExportStep() {
  const { state, update } = useStore();
  const [withBackups, setWithBackups] = useState(false);
  const [busy, setBusy] = useState('');

  const setSig = (i: number, patch: Partial<{ name: string; role: string }>) =>
    update({ signatures: state.signatures.map((s, j) => (j === i ? { ...s, ...patch } : s)) });

  const fileBase = `invigilation-roster${state.centre.code ? `-${state.centre.code}` : ''}`;

  const dl = async (kind: 'roster' | 'backups' | 'slips') => {
    setBusy('Building Word document…');
    try {
      if (kind === 'roster') {
        saveAs(await buildRosterDocx(state, withBackups), `${fileBase}${withBackups ? '-with-backups' : ''}.docx`);
      } else if (kind === 'backups') {
        saveAs(await buildBackupsDocx(state), `${fileBase}-backups.docx`);
      } else {
        saveAs(await buildSlipsDocx(state), `${fileBase}-person-wise.docx`);
      }
    } finally {
      setBusy('');
    }
  };

  const shortfall = (state.report?.shortfalls.length ?? 0) > 0;

  return (
    <>
      <div className="card">
        <h2>Export</h2>
        {shortfall && (
          <div className="alert error">
            The last solve left sessions short-staffed — the roster will have gaps. Go back to Allocate and resolve the
            shortfall first.
          </div>
        )}
        <p className="hint">
          The roster prints one page per date + session in the college's standard format. Room numbers left blank on
          the calendar step stay blank in the document for manual fill-in (in Word or on paper).
        </p>

        <h3>Signature block</h3>
        <div className="field-row">
          {state.signatures.map((s, i) => (
            <label key={i}>
              {s.role || `Signatory ${i + 1}`}
              <input value={s.name} onChange={(e) => setSig(i, { name: e.target.value })} placeholder="Name" />
              <input value={s.role} onChange={(e) => setSig(i, { role: e.target.value })} placeholder="Role (e.g. OIC SEM 2)" style={{ marginTop: 4 }} />
            </label>
          ))}
        </div>
        <p className="hint">The Principal's signature space is always added as the last column.</p>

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
        <div className="btn-row">
          <button className="btn" onClick={() => void dl('backups')} disabled={!!busy || state.backups.length === 0}>
            ⬇ Backup list, day-wise (.docx)
          </button>
          <button className="btn" onClick={() => void dl('slips')} disabled={!!busy || state.assignments.length === 0}>
            ⬇ Person-wise duty summary (.docx)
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
