# InvigiRoster

Fair invigilation duty rosters for exam centres — the companion app to [HallMap](https://github.com/ourbee/hallmap).

Live at https://ourbee.github.io/invigiroster/

Everything runs locally in the browser; no data leaves the device.

- **Start** shows the steps, what is done, and blank .xlsx templates for the availability sheet and the faculty list.
- **Upload** the availability responses (.xlsx/.csv/.pdf/.docx: Google Form export, the template, or your own layout; extra columns are ignored), the university Top Sheet Summary (PDF; scans are OCRed), an optional HallMap export (Word / PDF / per-room ZIP / JSON) for room-wise duties, and an optional faculty list that fills in initials, departments and P-Days, shows who skipped the form, and catches spelling mismatches. Uploading a newer version keeps people, leave, rooms and duties that still fit, and lists what changed.
- **Invigilators**: each day is free ✓, not free ✗, on leave L, or not answered ?. Answers such as "CL", "On leave" or "Not free" are understood; anything unclear shows as ? and is never guessed. Leave can also be entered as a period, which covers exam dates added later.
- **Calendar**: dates, sessions, counts and rooms, with built-in checks against the document's own totals and against sessions listed twice.
- **Allocate** in proportion to the days people gave. Nobody gets a duty on leave or on a day they are not free; never two sessions a day unless allowed; consecutive days only when unavoidable. Duty on someone's own P-Day (weekly off day) is a choice: never, only if nobody else is free (the default), or like any other day. Every exception and every gap is listed. Duties can be locked, changed by hand and undone; backups are picked for each day.
- **Export** the duty roster as .docx in the college's standard format (with or without backups; one mandatory OIC, any number of JOICs, Principal always last), plus the day-wise backup list and person-wise duty summary as .docx or as a name × exam-date tick matrix in .xlsx.

The **Data** menu saves everything to a backup file and restores it. `npm test` checks the rules above.

Created by [Ritwik Balo](https://github.com/ourbee).
