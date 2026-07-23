# InvigiRoster

Fair invigilation duty rosters for exam centres — the companion app to [HallMap](https://github.com/ourbee/hallmap).

Live at https://ourbee.github.io/invigiroster/

Everything runs locally in the browser; no data leaves the device.

- **Dashboard** shows the whole process at a glance and offers blank .xlsx templates for the availability sheet and the master faculty list.
- **Upload** the availability responses (.xlsx/.csv/.pdf/.docx — Google Form export, the template, or your own layout; extra columns are ignored), the university Top Sheet Summary (PDF — scans are OCRed), an optional HallMap export (Word / PDF / per-room ZIP / JSON) for room-wise duties, and an optional master faculty list (.xlsx/.csv/.pdf/.docx) that fills initials, departments and off days, flags who skipped the form, and catches spelling mismatches.
- **Review** invigilators (duplicate submissions auto-resolved, off-day cross-check, colour-highlighted duplicate initials) and the exam calendar (dates, sessions, counts — with built-in checksums against the document's own totals).
- **Allocate** with fairness proportional to declared availability: never two sessions a day, consecutive days only when unavoidable, double sessions only by explicit opt-in, ≥2 per-day backups, loud shortfall reports, lock/re-solve.
- **Export** the duty roster as .docx in the college's standard format (with or without backups; one mandatory OIC, any number of JOICs, Principal always last), plus the day-wise backup list and person-wise duty summary as .docx or as a name × exam-date tick matrix in .xlsx.

Created by [Ritwik Balo](https://github.com/ourbee).
