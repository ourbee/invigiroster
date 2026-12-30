/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import * as XLSX from 'xlsx';

// Blank .xlsx templates downloadable from the Dashboard (and the Upload boxes).
// Users may also bring their own files — the parsers only need the keyword
// columns, so the templates are a convenience, not a requirement.

function readMeSheet(lines: string[]): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet(lines.map((l) => [l]));
  ws['!cols'] = [{ wch: 110 }];
  return ws;
}

export function downloadAvailabilityTemplate(): void {
  const headers = ['Name', 'Initials', 'P-Day', '[DD/MM/YYYY (Day)]', '[DD/MM/YYYY (Day)]', '[DD/MM/YYYY (Day)]'];
  const ws = XLSX.utils.aoa_to_sheet([headers]);
  ws['!cols'] = [{ wch: 28 }, { wch: 10 }, { wch: 12 }, { wch: 20 }, { wch: 20 }, { wch: 20 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Availability');
  XLSX.utils.book_append_sheet(
    wb,
    readMeSheet([
      'InvigiRoster — Teacher availability template',
      '',
      'How to fill:',
      '1. One row per teacher. Name is required; Initials and P-Day are optional (initials are guessed from the name if blank).',
      '2. Replace each "[DD/MM/YYYY (Day)]" header with a real exam date, e.g. [05/09/2026 (Saturday)]. Add or delete date columns as needed.',
      '3. In each date cell, write Yes if the teacher is free, No (or leave blank) if not, or Leave (CL, medical leave…) if on leave.',
      '4. P-Day is the weekly off day: the weekday the teacher does not come to college, e.g. Monday.',
      '',
      'A Google Form response export works too — this template is only for collecting the data by hand.',
    ]),
    'ReadMe',
  );
  XLSX.writeFile(wb, 'invigiroster-availability-template.xlsx');
}

export function downloadMasterTemplate(): void {
  const ws = XLSX.utils.aoa_to_sheet([['Name', 'Initials', 'Department', 'P-Day']]);
  ws['!cols'] = [{ wch: 28 }, { wch: 10 }, { wch: 18 }, { wch: 12 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Faculty list');
  XLSX.utils.book_append_sheet(
    wb,
    readMeSheet([
      'InvigiRoster — Master faculty list template',
      '',
      'How to fill:',
      '1. One row per teacher in the college. Name is required; the other columns are optional but recommended.',
      '2. Initials are what print on the duty roster, e.g. RB for Rishav Bhowmick. If blank, initials are guessed from the name.',
      '3. P-Day is the weekly off day: the weekday the teacher does not come to college, e.g. Monday.',
      '',
      'Upload this on the Upload step: it fills initials, departments and P-Days automatically,',
      'flags teachers who did not fill the availability form, and catches spelling mismatches.',
    ]),
    'ReadMe',
  );
  XLSX.writeFile(wb, 'invigiroster-master-template.xlsx');
}
