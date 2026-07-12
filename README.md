# InvigiRoster

Fair invigilation duty rosters for exam centres — the companion app to [HallMap](https://github.com/ourbee/hallmap).

Everything runs locally in the browser; no data leaves the device.

- **Upload** the Google Form availability export (.xlsx/.csv), the university Top Sheet Summary (PDF — scans are OCRed), an optional HallMap export (Word / PDF / per-room ZIP / JSON) for room-wise duties, and an optional master faculty list.
- **Review** invigilators (duplicate submissions auto-resolved, off-day cross-check) and the exam calendar (dates, sessions, counts — with built-in checksums against the document's own totals).
- **Allocate** with fairness proportional to declared availability: never two sessions a day, consecutive days only when unavoidable, double sessions only by explicit opt-in, ≥2 per-day backups, loud shortfall reports, lock/re-solve.
- **Export** the duty roster as .docx in the college's standard format (with or without backups), a day-wise backup list, and person-wise duty slips.

Created by [Ritwik Balo](https://github.com/ourbee).
