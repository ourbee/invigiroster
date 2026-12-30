/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { version } from '../package.json';
import { useRef } from 'react';
import { saveAs } from 'file-saver';
import { StoreProvider, backupJson, readBackup, useStore } from './state/store';
import type { StepId } from './types';
import { STEP_ORDER } from './types';
import { STEPS } from './steps';
import { DashboardStep } from './components/steps/DashboardStep';
import { UploadStep } from './components/steps/UploadStep';
import { PeopleStep } from './components/steps/PeopleStep';
import { CalendarStep } from './components/steps/CalendarStep';
import { AllocateStep } from './components/steps/AllocateStep';
import { ExportStep } from './components/steps/ExportStep';

function DataMenu() {
  const { state, replace, reset } = useStore();
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => menu.current?.removeAttribute('open');

  const restore = async (file: File) => {
    const backup = readBackup(await file.text());
    if (!backup) {
      window.alert(`${file.name} is not an InvigiRoster backup.`);
      return;
    }
    const summary = `${backup.teachers.length} invigilators, ${backup.sessions.length} sessions and ${backup.assignments.length} duties`;
    if (window.confirm(`Replace everything here with this backup (${summary})?`)) replace(backup);
  };

  return (
    <details className="menu" ref={menu}>
      <summary className="btn small">Data ▾</summary>
      <div className="menu-items">
        <button
          onClick={() => {
            saveAs(
              new Blob([backupJson(state)], { type: 'application/json' }),
              `invigiroster-backup-${new Date().toLocaleDateString('en-CA')}.json`,
            );
            close();
          }}
        >
          Save a backup
        </button>
        <label>
          Restore a backup
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              close();
              if (file) void restore(file);
            }}
          />
        </label>
        <button
          className="danger"
          onClick={() => {
            close();
            if (window.confirm('Clear everything and start a new roster? Uploaded data and duties will be lost.')) reset();
          }}
        >
          Start over
        </button>
      </div>
    </details>
  );
}

function Shell() {
  const { state, update, saveFailed } = useStore();
  const step = state.step;
  const at = STEP_ORDER.indexOf(step);
  const go = (id: StepId) => {
    update({ step: id });
    window.scrollTo(0, 0);
  };

  return (
    <>
      <header className="app-header">
        <span className="logo">InvigiRoster</span>
        <span className="tagline">Fair invigilation duty rosters, companion to HallMap</span>
        <span className="spacer" />
        <DataMenu />
      </header>

      {saveFailed && (
        <div className="alert error">
          This browser could not save your work. Use Data → Save a backup before closing the page.
        </div>
      )}

      <nav className="stepper" aria-label="Steps">
        {STEP_ORDER.map((id, i) => {
          const done = id !== 'dashboard' && STEPS[id].done(state);
          return (
            <button
              key={id}
              className={`step-btn${step === id ? ' current' : ''}${done ? ' done' : ''}`}
              aria-current={step === id ? 'step' : undefined}
              onClick={() => go(id)}
            >
              <span className="num">{done && step !== id ? '✓' : i + 1}</span>
              <span className="lbl">
                {STEPS[id].label}
                <span className="sub">{STEPS[id].sub}</span>
              </span>
            </button>
          );
        })}
      </nav>

      {step === 'dashboard' && <DashboardStep />}
      {step === 'upload' && <UploadStep />}
      {step === 'people' && <PeopleStep />}
      {step === 'calendar' && <CalendarStep />}
      {step === 'allocate' && <AllocateStep />}
      {step === 'export' && <ExportStep />}

      {step !== 'dashboard' && (
        <div className="step-links">
          <button className="btn" onClick={() => go(STEP_ORDER[at - 1])}>
            ← {STEPS[STEP_ORDER[at - 1]].label}
          </button>
          {at < STEP_ORDER.length - 1 && (
            <button className={`btn next ${STEPS[step].done(state) ? 'primary' : ''}`} onClick={() => go(STEP_ORDER[at + 1])}>
              Next: {STEPS[STEP_ORDER[at + 1]].label} →
            </button>
          )}
        </div>
      )}

      <p className="footer-note">
        <a className="suite-link" href="https://ourbee.github.io/college-suite/">
          ← Return to College Suite
        </a>
        <br />
        Everything runs locally in your browser — no data is uploaded anywhere. Work is saved automatically on this
        device.
        <br />
        Created by{' '}
        <a href="https://github.com/ourbee" target="_blank" rel="noopener noreferrer">
          Ritwik Balo
        </a>
        <br />
        <span className="footer-copyright">© 2026 Ritwik Balo. All rights reserved. Version {version}</span>
      </p>
    </>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
