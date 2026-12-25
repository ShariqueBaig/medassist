# Security

## What version 3 fixed

| Version 2 | Version 3 |
|---|---|
| Any visitor could read every patient, appointment and prescription through the API | Every private route needs a session, and each query is limited to that user |
| Signing in only changed browser storage | Random session token in an HttpOnly, SameSite=Strict cookie; only its hash is stored |
| Chat, notes and AI replies were inserted as HTML | Text is always set as text, and the content policy blocks inline scripts |
| Any socket could join or end any call and name itself as any speaker | Identity comes from the session; only that visit's doctor and patient may join |
| The Gemini key was kept in each browser | The key stays on the server |
| Two people could book one slot | Database unique indexes refuse it |
| Visits without a chat showed invented symptoms and diagnoses | Shows the patient's own words, or says there are none |

## Rules the design follows

- **Doctors see only patients who booked with them**, and only their own past visits.
- **Opening a record is logged.** Patients can read the log. Database triggers refuse edits and deletions.
- **AI has no authority.** It cannot book, prescribe or change a record. Replies are checked against a fixed shape.
- **Emergencies are checked by fixed rules first**, in English, Urdu and Roman Urdu, before a model is called.
- **Less data leaves the server.** Emails, Pakistani mobile numbers and CNIC numbers are removed before a Gemini call, and account names are not sent. Free text can still identify someone.
- **The voice reads only the assistant's own words.** The browser cannot send text to be spoken. The app signs in to Azure AI Speech with its managed identity, so there is no key.

## Known limits

This is a demonstration. Do not use it with real patients. Before that it would need, at least:

- clinical review of the emergency rules, prompts and wording
- a legal and privacy review, and an AI provider agreement that covers health data
- encryption at rest, backups and a server database (sql.js rewrites one file and supports one server process)
- email verification, password reset and two-step sign-in for doctors
- a drug database: the allergy check only compares names, so it misses related medicines
- a TURN server, since some networks block direct calls
- an independent security test

Voice typing and call transcripts use the browser's speech service, which may process audio outside the device.
