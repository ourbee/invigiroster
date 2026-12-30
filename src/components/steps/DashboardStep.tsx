/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { useStore } from '../../state/store';
import { STEPS, nextStep } from '../../steps';
import type { StepId } from '../../types';
import { downloadAvailabilityTemplate, downloadMasterTemplate } from '../../lib/templates';

const FLOW: { step: StepId; what: string }[] = [
  { step: 'upload', what: 'The availability form is all you need. The exam summary, HallMap rooms and faculty list save typing.' },
  { step: 'people', what: 'Check who is free when. Enter leave and P-Days.' },
  { step: 'calendar', what: 'Check the exam dates, sessions and number of candidates.' },
  { step: 'allocate', what: 'Duties are shared out fairly, 1 invigilator per 20 candidates. Change any of them by hand.' },
  { step: 'export', what: 'Download the roster, the backup list and person-wise summaries.' },
];

export function DashboardStep() {
  const { state, update } = useStore();
  const next = nextStep(state);
  const started = state.teachers.length > 0 || state.sessions.length > 0;

  return (
    <>
      <div className="card">
        <h2>Make a duty roster</h2>
        <ol className="flow-list">
          {FLOW.map(({ step, what }, i) => {
            const done = STEPS[step].done(state);
            return (
              <li key={step} className={done ? 'done' : ''}>
                <button onClick={() => update({ step })}>
                  <span className="num">{done ? '✓' : i + 1}</span>
                  <span>
                    <strong>{STEPS[step].label}</strong>
                    <span className="muted">{what}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <button className="btn primary" onClick={() => update({ step: next })}>
          {started ? 'Continue' : 'Start'}: {STEPS[next].label} →
        </button>
      </div>

      <div className="card">
        <h2>Files you can use</h2>
        <div className="grid-scroll">
          <table className="data">
            <tbody>
              <tr>
                <td>
                  <strong>Teacher availability</strong> <span className="pill red">required</span>
                </td>
                <td>Google Form export or your own sheet (.xlsx, .csv, .pdf, .docx)</td>
                <td>
                  <button className="link-btn" onClick={downloadAvailabilityTemplate}>⬇ Blank template</button>
                </td>
              </tr>
              <tr>
                <td><strong>University top sheet summary</strong></td>
                <td>PDF, scan or photo. Gives the dates and candidate counts</td>
                <td />
              </tr>
              <tr>
                <td><strong>HallMap seating export</strong></td>
                <td>Gives duties room by room</td>
                <td />
              </tr>
              <tr>
                <td><strong>Faculty list</strong></td>
                <td>Fills in initials, departments and P-Days, and shows who skipped the form</td>
                <td>
                  <button className="link-btn" onClick={downloadMasterTemplate}>⬇ Blank template</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="hint" style={{ margin: '10px 0 0' }}>
          Your own layouts work too. The app looks for columns such as Name, Initials and P-Day, and ignores the rest.
        </p>
      </div>
    </>
  );
}
