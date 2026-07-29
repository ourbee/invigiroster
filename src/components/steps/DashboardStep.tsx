/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { useStore } from '../../state/store';
import { downloadAvailabilityTemplate, downloadMasterTemplate } from '../../lib/templates';

const FLOW = [
  ['Collect availability', 'Google Form or the blank template'],
  ['Upload files', 'availability + optional extras'],
  ['Review invigilators', 'initials, off days, who is in'],
  ['Check exam calendar', 'dates, sessions, rooms'],
  ['Allocate duties', 'fair auto-assignment'],
  ['Export', 'Word roster + Excel summaries'],
];

export function DashboardStep() {
  const { update } = useStore();

  return (
    <>
      <div className="card">
        <h2>How InvigiRoster works</h2>
        <p className="hint">
          Turns teacher availability into a fair invigilation duty roster in your college's format. Everything runs in
          your browser — nothing is uploaded anywhere.
        </p>
        <div className="flow">
          {FLOW.map(([title, sub], i) => (
            <span key={title} style={{ display: 'contents' }}>
              {i > 0 && <span className="flow-arrow">→</span>}
              <span className="flow-step">
                <strong>{title}</strong>
                <small>{sub}</small>
              </span>
            </span>
          ))}
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h2>What you'll need</h2>
          <table className="data">
            <tbody>
              <tr>
                <td><strong>Teacher availability</strong> <span className="pill red">required</span></td>
                <td>Google Form export or your own sheet — .xlsx, .csv, .pdf or .docx</td>
              </tr>
              <tr>
                <td><strong>University top sheet summary</strong> <span className="pill blue">optional</span></td>
                <td>PDF (scans are OCRed) — authoritative dates and candidate counts</td>
              </tr>
              <tr>
                <td><strong>HallMap seating export</strong> <span className="pill blue">optional</span></td>
                <td>Enables room-wise duty tables</td>
              </tr>
              <tr>
                <td><strong>Master faculty list</strong> <span className="pill blue">optional</span></td>
                <td>Fills initials, departments and off days; flags who skipped the form</td>
              </tr>
            </tbody>
          </table>
          <h3 style={{ marginTop: 14 }}>Blank templates</h3>
          <div className="btn-row">
            <button className="btn" onClick={downloadAvailabilityTemplate}>⬇ Availability template (.xlsx)</button>
            <button className="btn" onClick={downloadMasterTemplate}>⬇ Master list template (.xlsx)</button>
          </div>
          <p className="hint" style={{ marginTop: 8 }}>
            Already have your own files? Use them as they are — the app only needs columns like Name, Initials and Off
            day, and ignores the rest.
          </p>
        </div>

        <div className="card">
          <h2>What the app does for you</h2>
          <ul className="dash-list">
            <li>Cleans messy form data: duplicate submissions, ALL-CAPS names, spelling mismatches against the master list.</li>
            <li>Auto-fills initials and off days, and highlights teachers who share the same initials.</li>
            <li>Works out invigilators needed per room (1 per 20 candidates) from HallMap or the summary sheet.</li>
            <li>Allocates duties fairly — respects availability, avoids consecutive days, spreads the load evenly.</li>
            <li>Picks day-wise backup invigilators.</li>
            <li>Exports the duty roster (Word), plus backup list and person-wise summary (Word and Excel).</li>
          </ul>
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button className="btn primary" onClick={() => update({ step: 'upload' })}>
              Start → Upload
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
