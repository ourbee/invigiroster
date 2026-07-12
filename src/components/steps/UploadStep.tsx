import { useState } from 'react';
import { useStore } from '../../state/store';
import { Dropzone } from '../Dropzone';
import { parseAvailabilityWorkbook, parseMasterWorkbook } from '../../lib/parseAvailability';
import { linesToSessions, parseSummaryPdf } from '../../lib/parseSummary';
import { parseHallMapFile, roomsToGroups } from '../../lib/parseHallMap';
import type { HallMapRoom } from '../../lib/parseHallMap';
import type { Session } from '../../types';
import { normKey, uid } from '../../lib/normalize';

interface BoxState {
  file: string;
  info: string;
  warnings: string[];
  error: string;
}

const emptyBox: BoxState = { file: '', info: '', warnings: [], error: '' };

export function UploadStep() {
  const { state, update } = useStore();
  const [avail, setAvail] = useState<BoxState>(emptyBox);
  const [summary, setSummary] = useState<BoxState>(emptyBox);
  const [hallmap, setHallmap] = useState<BoxState>(emptyBox);
  const [master, setMaster] = useState<BoxState>(emptyBox);
  const [busy, setBusy] = useState('');

  // ---- 1. Availability form (required) ----
  const onAvailability = async (files: File[]) => {
    const f = files[0];
    try {
      setBusy('Reading availability form…');
      const res = parseAvailabilityWorkbook(await f.arrayBuffer(), f.name);
      update({ teachers: res.teachers, formDates: res.dates, assignments: [], backups: [], report: null });
      setAvail({
        file: f.name,
        info: `${res.teachers.length} invigilators, ${res.dates.length} date columns.`,
        warnings: res.warnings,
        error: '',
      });
    } catch (e) {
      setAvail({ ...emptyBox, file: f.name, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy('');
    }
  };

  // ---- 2. Top Sheet Summary (optional, authoritative dates) ----
  const onSummary = async (files: File[]) => {
    const f = files[0];
    try {
      setBusy('Reading summary sheet…');
      let res;
      if (/\.pdf$/i.test(f.name)) {
        try {
          res = await parseSummaryPdf(await f.arrayBuffer());
        } catch (err) {
          if (err instanceof Error && err.message === 'NO_TEXT_LAYER') {
            const { ocrPdf } = await import('../../lib/ocr');
            const lines = await ocrPdf(await f.arrayBuffer(), setBusy);
            res = linesToSessions(lines);
            res.warnings.push('This PDF was scanned, so OCR was used — double-check every number on the Exam calendar step.');
          } else throw err;
        }
      } else if (/\.(png|jpe?g|webp)$/i.test(f.name)) {
        const { ocrImageFile } = await import('../../lib/ocr');
        res = linesToSessions(await ocrImageFile(f, setBusy));
        res.warnings.push('Parsed via OCR from an image — double-check every number on the Exam calendar step.');
      } else {
        throw new Error('Upload the summary as PDF (or a photo/scan of it).');
      }
      update({
        sessions: res.sessions,
        centre: {
          ...state.centre,
          name: state.centre.name || res.centreName,
          code: state.centre.code || res.centreCode,
          examName: state.centre.examName || res.examName,
        },
        assignments: [],
        backups: [],
        report: null,
      });
      const days = new Set(res.sessions.map((s) => s.date)).size;
      setSummary({
        file: f.name,
        info: `${res.sessions.length} exam sessions across ${days} days, ${res.sessions.reduce((n, s) => n + s.totalCandidates, 0)} candidate entries.`,
        warnings: res.warnings,
        error: '',
      });
    } catch (e) {
      setSummary({ ...emptyBox, file: f.name, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy('');
    }
  };

  // ---- 3. HallMap output (optional; enables room-wise rosters) ----
  const onHallMap = async (files: File[]) => {
    try {
      setBusy('Reading HallMap export…');
      const allRooms: HallMapRoom[] = [];
      const warnings: string[] = [];
      for (const f of files) {
        const res = await parseHallMapFile(f);
        allRooms.push(...res.rooms);
        warnings.push(...res.warnings);
      }
      if (!allRooms.length) throw new Error('No room sheets recognised in the file(s).');

      // Attach rooms to sessions by date + session; create sessions that
      // don't exist yet (HallMap-only workflow, no summary sheet).
      const sessions: Session[] = [...state.sessions];
      let created = 0;
      const grouped = new Map<string, HallMapRoom[]>();
      for (const r of allRooms) {
        const key = `${r.date}|${r.session}`;
        grouped.set(key, [...(grouped.get(key) ?? []), r]);
      }
      for (const [key, rooms] of grouped) {
        const [date, sess] = key.split('|');
        if (!date) {
          warnings.push(`${rooms.length} room sheet(s) had no readable date — skipped.`);
          continue;
        }
        let target = sessions.find((s) => s.date === date && (!sess || s.session === sess));
        if (!target) {
          target = {
            id: uid('s'),
            date,
            session: (sess || 'Morning') as Session['session'],
            courseLabel: '',
            timing: sess === 'Afternoon' ? '2 P.M. – 5 P.M.' : '10 A.M. – 1 P.M.',
            reportingTime: sess === 'Afternoon' ? '1:30 P.M.' : '9:30 A.M.',
            subjects: [],
            totalCandidates: 0,
            rooms: [],
            roomsFromHallMap: true,
          };
          sessions.push(target);
          created++;
        }
        target.rooms = roomsToGroups(rooms);
        target.roomsFromHallMap = true;
        const roomTotal = rooms.reduce((n, r) => n + r.strength, 0);
        if (target.totalCandidates && roomTotal !== target.totalCandidates) {
          warnings.push(
            `${date} ${target.session}: HallMap rooms total ${roomTotal} but the summary sheet says ${target.totalCandidates} — check on the Exam calendar step.`,
          );
        }
        if (!target.totalCandidates) target.totalCandidates = roomTotal;
      }
      update({ sessions, assignments: [], backups: [], report: null });
      setHallmap({
        file: files.map((f) => f.name).join(', '),
        info: `${allRooms.length} room sheets matched${created ? `, ${created} session(s) created from HallMap data` : ''}.`,
        warnings,
        error: '',
      });
    } catch (e) {
      setHallmap({ ...emptyBox, file: files.map((f) => f.name).join(', '), error: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy('');
    }
  };

  // ---- 4. Master faculty list (optional) ----
  const onMaster = async (files: File[]) => {
    const f = files[0];
    try {
      setBusy('Reading master list…');
      const rows = parseMasterWorkbook(await f.arrayBuffer());
      if (!rows.length) throw new Error('No rows with names found.');
      const nk = normKey;
      const teachers = [...state.teachers];
      let matched = 0;
      const missing: string[] = [];
      for (const row of rows) {
        const key = nk(row.name);
        const t = teachers.find((x) => x.normKey === key);
        if (t) {
          matched++;
          if (row.initials) t.initials = row.initials;
          if (row.dept) t.dept = row.dept;
          if (row.offDay) t.offDay = row.offDay;
        } else {
          missing.push(row.name);
        }
      }
      update({ teachers });
      setMaster({
        file: f.name,
        info: `${matched} of ${rows.length} matched to form respondents.`,
        warnings: missing.length
          ? [`Did not fill the form (add them manually on the Invigilators step if they should get duties): ${missing.join(', ')}`]
          : [],
        error: '',
      });
    } catch (e) {
      setMaster({ ...emptyBox, file: f.name, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy('');
    }
  };

  const boxes: {
    key: string;
    title: string;
    hint: string;
    accept: string;
    state: BoxState;
    handler: (files: File[]) => void;
    required?: boolean;
  }[] = [
    {
      key: 'avail',
      title: '1 · Availability form responses (required)',
      hint: 'Google Form export — .xlsx or .csv with one column per exam date',
      accept: '.xlsx,.xls,.csv',
      state: avail,
      handler: onAvailability,
      required: true,
    },
    {
      key: 'summary',
      title: '2 · University Top Sheet Summary (recommended)',
      hint: 'PDF from the university — authoritative dates, sessions and candidate counts. Scans/photos are OCRed.',
      accept: '.pdf,.png,.jpg,.jpeg',
      state: summary,
      handler: onSummary,
    },
    {
      key: 'hallmap',
      title: '3 · HallMap seating export (optional)',
      hint: 'HallMap\'s Word, PDF, per-room ZIP, or JSON — enables room-wise duty tables',
      accept: '.docx,.pdf,.zip,.json',
      state: hallmap,
      handler: onHallMap,
    },
    {
      key: 'master',
      title: '4 · Master faculty list (optional)',
      hint: 'Name / Initials / Department / Off day — .xlsx or .csv. Fills initials and flags who skipped the form.',
      accept: '.xlsx,.xls,.csv',
      state: master,
      handler: onMaster,
    },
  ];

  const canContinue = state.teachers.length > 0;

  return (
    <>
      <div className="card">
        <h2>Upload your data</h2>
        <p className="hint">
          Only the availability form is mandatory — everything else can be added here or entered manually on the next
          steps. Drag &amp; drop works on every box.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 12 }}>
          {boxes.map((b) => (
            <div key={b.key}>
              <Dropzone title={b.title} hint={b.hint} accept={b.accept} onFiles={b.handler} busy={busy}>
                {b.state.file && !b.state.error && (
                  <div className="dz-file" onClick={(e) => e.stopPropagation()}>
                    ✅ {b.state.file} — {b.state.info}
                  </div>
                )}
                {b.state.error && (
                  <div className="alert error" style={{ marginTop: 8 }} onClick={(e) => e.stopPropagation()}>
                    {b.state.error}
                  </div>
                )}
              </Dropzone>
              {b.state.warnings.map((w, i) => (
                <div key={i} className="alert warn" style={{ marginTop: 6 }}>
                  {w}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>Centre details (printed on every roster page)</h2>
        <div className="field-row">
          <label>
            College / centre name
            <input value={state.centre.name} onChange={(e) => update({ centre: { ...state.centre, name: e.target.value } })} placeholder="Rani Birla Girls' College" style={{ minWidth: 260 }} />
          </label>
          <label>
            Centre code
            <input value={state.centre.code} onChange={(e) => update({ centre: { ...state.centre, code: e.target.value } })} placeholder="033" style={{ width: 90 }} />
          </label>
          <label>
            Address
            <input value={state.centre.address} onChange={(e) => update({ centre: { ...state.centre, address: e.target.value } })} placeholder="38, Shakespeare Sarani, Kolkata-17" style={{ minWidth: 280 }} />
          </label>
          <label>
            Exam name
            <input value={state.centre.examName} onChange={(e) => update({ centre: { ...state.centre, examName: e.target.value } })} placeholder="University of Calcutta B.A/B.Sc Semester II, Examination 2024 (under CCF, 2022)" style={{ minWidth: 380 }} />
          </label>
        </div>
        <div className="btn-row">
          <button className="btn primary" disabled={!canContinue} onClick={() => update({ step: 'people' })}>
            Continue → Invigilators {canContinue ? '' : '(upload the availability form first)'}
          </button>
        </div>
      </div>
    </>
  );
}
