/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { StoreProvider, useStore } from './state/store';
import type { StepId } from './types';
import { STEP_ORDER } from './types';
import { DashboardStep } from './components/steps/DashboardStep';
import { UploadStep } from './components/steps/UploadStep';
import { PeopleStep } from './components/steps/PeopleStep';
import { CalendarStep } from './components/steps/CalendarStep';
import { AllocateStep } from './components/steps/AllocateStep';
import { ExportStep } from './components/steps/ExportStep';

const STEPS: { id: StepId; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'upload', label: 'Upload' },
  { id: 'people', label: 'Invigilators' },
  { id: 'calendar', label: 'Exam calendar' },
  { id: 'allocate', label: 'Allocate' },
  { id: 'export', label: 'Export' },
];

function Shell() {
  const { state, update, reset } = useStore();
  const step = state.step;
  const idx = STEP_ORDER.indexOf(step);

  return (
    <>
      <header className="app-header">
        <span className="logo">InvigiRoster</span>
        <span className="tagline">Fair invigilation duty rosters — companion to HallMap</span>
        <span className="spacer" />
        <button
          className="btn small"
          onClick={() => {
            if (confirm('Clear everything and start a new roster? Uploaded data and assignments will be lost.')) reset();
          }}
        >
          Start over
        </button>
      </header>

      <nav className="stepper">
        {STEPS.map((s, i) => (
          <button
            key={s.id}
            className={`step-btn${step === s.id ? ' current' : ''}${i < idx ? ' done' : ''}`}
            onClick={() => update({ step: s.id })}
          >
            <span className="num">{i + 1}</span>
            {s.label}
          </button>
        ))}
      </nav>

      {step === 'dashboard' && <DashboardStep />}
      {step === 'upload' && <UploadStep />}
      {step === 'people' && <PeopleStep />}
      {step === 'calendar' && <CalendarStep />}
      {step === 'allocate' && <AllocateStep />}
      {step === 'export' && <ExportStep />}

      <p className="footer-note">
        Everything runs locally in your browser — no data is uploaded anywhere. Work is saved automatically on this
        device.
        <br />
        Created by{' '}
        <a href="https://github.com/ourbee" target="_blank" rel="noopener noreferrer">
          Ritwik Balo
        </a>
        <br />
        <span className="footer-copyright">© 2026 Ritwik Balo. All rights reserved.</span>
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
