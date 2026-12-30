/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { useState } from 'react';
import { useStore } from '../../state/store';
import { Dropzone } from '../Dropzone';
import { applyMasterToTeachers, notOnList, parseAvailabilityFile, parseMasterFile } from '../../lib/parseAvailability';
import { linesToSessions, parseSummaryPdf } from '../../lib/parseSummary';
import { parseHallMapFile, roomsToGroups } from '../../lib/parseHallMap';
import type { HallMapRoom } from '../../lib/parseHallMap';
import type { Session, UploadChip, UploadKey } from '../../types';
import { clashWarnings, keepKnown, moveIntoRooms, mergeRooms, mergeSessions, mergeTeachers, newSession } from '../../lib/merge';
import { currentRoster } from '../../lib/staffing';
import { downloadAvailabilityTemplate, downloadMasterTemplate } from '../../lib/templates';

const emptyChip: UploadChip = { file: '', info: '', warnings: [], error: '' };

export function UploadStep() {
  const { state, update, latest } = useStore();
  const [busy, setBusy] = useState('');
  const [busyBox, setBusyBox] = useState<UploadKey | ''>('');

  // Chips live in the store (and localStorage) so navigating away and back
  // — or reloading — keeps them visible.
  const chip = (key: UploadKey): UploadChip => state.uploads[key] ?? emptyChip;
  const setChip = (key: UploadKey, c: UploadChip, extra: Partial<typeof state> = {}) =>
    update({ ...extra, uploads: { ...latest().uploads, [key]: c } });

  // Duties already given stay where they still fit; say so rather than let a
  // changed calendar or list pass unnoticed.
  const dutiesNote = (kept: number): string[] => {
    const lost = currentRoster(latest()).assignments.length - kept;
    return [
      kept > 0 && `Duties already given were kept (${kept}). Check them on the Allocate step.`,
      lost > 0 && `Duties removed because the person or room is gone: ${lost}.`,
    ].filter((x): x is string => Boolean(x));
  };
  const onlyFirst = (files: File[]) => (files.length > 1 ? [`Only ${files[0].name} was read; this box takes one file.`] : []);

  // ---- 1. Availability form (required) ----
  const onAvailability = async (files: File[]) => {
    const f = files[0];
    try {
      setBusy('Reading availability form…');
      const res = await parseAvailabilityFile(f);
      const now = latest();
      const { teachers: merged, removed } = mergeTeachers(now.teachers, res.teachers, res.dates);
      const warnings = [...onlyFirst(files), ...res.warnings];
      if (removed.length) {
        warnings.push(`Not in this file, so taken off the list: ${removed.map((t) => t.name).join(', ')}.`);
      }
      // Master list already uploaded (either order works): merge it now.
      let teachers = merged;
      if (now.masterRows.length) {
        const withMaster = applyMasterToTeachers(merged, now.masterRows);
        teachers = withMaster.teachers;
        warnings.push(...withMaster.warnings);
      } else {
        warnings.push(...clashWarnings(teachers));
      }
      const kept = keepKnown(teachers, now.assignments, now.backups);
      warnings.push(...dutiesNote(currentRoster({ ...now, ...kept }).assignments.length));
      setChip(
        'avail',
        {
          file: f.name,
          info: `${res.teachers.length} invigilators, ${res.dates.length} dates.`,
          warnings,
          error: '',
        },
        { teachers, formDates: res.dates, ...kept, report: null },
      );
    } catch (e) {
      setChip('avail', { ...emptyChip, file: f.name, error: e instanceof Error ? e.message : String(e) });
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
      const now = latest();
      const days = new Set(res.sessions.map((s) => s.date)).size;
      const { sessions, removed } = mergeSessions(now.sessions, res.sessions);
      const warnings = [...onlyFirst(files), ...res.warnings];
      if (removed.length) {
        warnings.push(`Not in this summary, so taken off the calendar: ${removed.map((s) => `${s.date} ${s.session.toLowerCase()}`).join(', ')}.`);
      }
      warnings.push(...dutiesNote(currentRoster({ ...now, sessions }).assignments.length));
      setChip(
        'summary',
        {
          file: f.name,
          info: `${res.sessions.length} exam sessions across ${days} days, ${res.sessions.reduce((n, s) => n + s.totalCandidates, 0)} candidate entries.`,
          warnings,
          error: '',
        },
        {
          sessions,
          centre: {
            ...now.centre,
            name: now.centre.name || res.centreName,
            code: now.centre.code || res.centreCode,
            examName: now.centre.examName || res.examName,
          },
          report: null,
        },
      );
    } catch (e) {
      setChip('summary', { ...emptyChip, file: f.name, error: e instanceof Error ? e.message : String(e) });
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
      const now = latest();
      const sessions: Session[] = now.sessions.map((s) => ({ ...s }));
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
          target = newSession(date, (sess || 'Morning') as Session['session']);
          sessions.push(target);
          created++;
        }
        const merged = mergeRooms(target.rooms, roomsToGroups(rooms));
        target.rooms = merged.rooms;
        if (merged.conflicts.length) {
          warnings.push(`${date} ${target.session}: room ${merged.conflicts.join(', ')} appears twice with different numbers of students; the first was used.`);
        }
        target.roomsFromHallMap = true;
        const roomTotal = target.rooms.reduce((n, r) => n + r.strength, 0);
        if (target.totalCandidates && roomTotal !== target.totalCandidates) {
          warnings.push(
            `${date} ${target.session}: HallMap rooms total ${roomTotal} but the summary sheet says ${target.totalCandidates} — check on the Exam calendar step.`,
          );
        }
        if (!target.totalCandidates) target.totalCandidates = roomTotal;
      }
      const assignments = moveIntoRooms(now.assignments, sessions);
      warnings.push(...dutiesNote(currentRoster({ ...now, sessions, assignments }).assignments.length));
      setChip(
        'hallmap',
        {
          file: files.map((f) => f.name).join(', '),
          info: `${allRooms.length} room sheets matched${created ? `, ${created} session(s) created from HallMap data` : ''}.`,
          warnings,
          error: '',
        },
        { sessions, assignments, report: null },
      );
    } catch (e) {
      setChip('hallmap', { ...emptyChip, file: files.map((f) => f.name).join(', '), error: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy('');
    }
  };

  // ---- 4. Master faculty list (optional) ----
  const onMaster = async (files: File[]) => {
    const f = files[0];
    try {
      setBusy('Reading master list…');
      const rows = await parseMasterFile(f);
      if (!rows.length) throw new Error('No rows with names found.');
      const teachers = latest().teachers;
      if (teachers.length) {
        const merged = applyMasterToTeachers(teachers, rows);
        setChip(
          'master',
          {
            file: f.name,
            info: `${rows.length} teachers; ${merged.matched} matched, ${notOnList(merged.teachers, rows).length} not on the invigilator list.`,
            warnings: [...onlyFirst(files), ...merged.warnings],
            error: '',
          },
          { teachers: merged.teachers, masterRows: rows },
        );
      } else {
        setChip(
          'master',
          {
            file: f.name,
            info: `${rows.length} teachers stored — they'll be merged automatically when the availability form is uploaded.`,
            warnings: [],
            error: '',
          },
          { masterRows: rows },
        );
      }
    } catch (e) {
      setChip('master', { ...emptyChip, file: f.name, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy('');
    }
  };

  const boxes: {
    key: UploadKey;
    title: string;
    hint: string;
    accept: string;
    handler: (files: File[]) => Promise<void>;
    template?: () => void;
  }[] = [
    {
      key: 'avail',
      title: 'Teacher availability (required)',
      hint: 'Google Form export or your own sheet, with one column per exam date (.xlsx, .csv, .pdf, .docx)',
      accept: '.xlsx,.xls,.csv,.pdf,.docx',
      handler: onAvailability,
      template: downloadAvailabilityTemplate,
    },
    {
      key: 'summary',
      title: 'University top sheet summary (recommended)',
      hint: 'Gives the dates, sessions and candidate counts (PDF, scan or photo)',
      accept: '.pdf,.png,.jpg,.jpeg',
      handler: onSummary,
    },
    {
      key: 'hallmap',
      title: 'HallMap seating export (optional)',
      hint: 'Gives duties room by room (.json, .docx, .pdf, .zip)',
      accept: '.docx,.pdf,.zip,.json',
      handler: onHallMap,
    },
    {
      key: 'master',
      title: 'Faculty list (optional)',
      hint: 'Fills in initials, departments and P-Days (.xlsx, .csv, .pdf, .docx)',
      accept: '.xlsx,.xls,.csv,.pdf,.docx',
      handler: onMaster,
      template: downloadMasterTemplate,
    },
  ];

  return (
    <>
      <div className="card">
        <h2>Upload</h2>
        <p className="hint">
          Drop files on the boxes, in any order. Uploading a newer version later keeps the duties and leave you have
          already entered.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 12 }}>
          {boxes.map((b) => {
            const c = chip(b.key);
            return (
              <div key={b.key}>
                <Dropzone title={b.title} hint={b.hint} accept={b.accept} onFiles={(files) => { setBusyBox(b.key); void b.handler(files); }} busy={busyBox === b.key ? busy : ''}>
                  {c.file && !c.error && (
                    <div className="dz-file" onClick={(e) => e.stopPropagation()}>
                      ✓ {c.file}: {c.info}
                    </div>
                  )}
                  {c.error && (
                    <div className="alert error" style={{ marginTop: 8 }} onClick={(e) => e.stopPropagation()}>
                      {c.error}
                    </div>
                  )}
                </Dropzone>
                {b.template && (
                  <div style={{ marginTop: 4, textAlign: 'right' }}>
                    <button className="link-btn" onClick={b.template}>⬇ Blank template</button>
                  </div>
                )}
                {c.warnings.map((w, i) => (
                  <div key={i} className="alert warn" style={{ marginTop: 6 }}>
                    {w}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <h2>Centre details</h2>
        <p className="hint">Printed on every roster page. The summary fills in most of it.</p>
        <div className="field-row">
          <label>
            College / centre name
            <input value={state.centre.name} onChange={(e) => update({ centre: { ...state.centre, name: e.target.value } })} placeholder="Your college name" style={{ width: 260 }} />
          </label>
          <label>
            Centre code
            <input value={state.centre.code} onChange={(e) => update({ centre: { ...state.centre, code: e.target.value } })} placeholder="e.g. 042" style={{ width: 90 }} />
          </label>
          <label>
            Address
            <input value={state.centre.address} onChange={(e) => update({ centre: { ...state.centre, address: e.target.value } })} placeholder="Street, City – PIN" style={{ width: 280 }} />
          </label>
          <label>
            Exam name
            <input value={state.centre.examName} onChange={(e) => update({ centre: { ...state.centre, examName: e.target.value } })} placeholder="e.g. University B.A./B.Sc. Semester II Examination 2026" style={{ width: 380 }} />
          </label>
        </div>
      </div>
    </>
  );
}
