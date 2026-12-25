# MedAssist

A telemedicine demo in English and Urdu. Patients describe symptoms, book the right doctor and have a video visit. Doctors get an intake summary, write prescriptions and share notes.

**[Try the live demo](https://medassist-sharique.azurewebsites.net)** (choose a demo person; the first load can take a minute)

![Patient home](docs/images/home.png)

> **A demonstration, not a medical service.** All people in the demo are fictional. Do not enter real health information.

I first built MedAssist as an intern at Zetsol in January 2026. Version 3 is a rebuild focused on security: [what was wrong and how it was fixed](docs/SECURITY.md).

## Features

**Patients**
- AI intake chat (Gemini) with a face that speaks each reply in English or Urdu, which asks follow-up questions and suggests a specialty. Fixed rules show an emergency notice for danger signs
- Booking, rescheduling and cancelling, with a reminder while the app is open
- Audio and video calls
- Prescriptions, refill requests and visit notes
- A log of who opened their record, and a download of their data

**Doctors**
- Today's visits and refill requests
- Allergies, conditions, intake summary and full chat in one view
- Optional call transcript and suggested questions
- Prescribing with an allergy-name warning, and visit notes

![Doctor view](docs/images/doctor.png)

## Run it

Needs Node.js 22.9 or newer.

```bash
npm install
npm start
```

Open http://localhost:3000 and choose a demo person. To try a call, sign in as Ahmed Raza in one browser and Dr. Fatima Rizwan in another (or a private window).

Or with Docker: `docker compose up --build`

**The intake chat needs a Gemini key.** Copy `.env.example` to `.env` and set `GEMINI_API_KEY`. Without one the chat says it is unavailable and offers booking. Everything else still works.

## How it works

```mermaid
flowchart LR
    B[Browser] -- "session cookie, JSON" --> A[Express API]
    B -- "call signals" --> S[Socket.IO]
    B <-. "WebRTC audio and video" .-> B2[Other browser]
    A --> D[(SQLite)]
    S --> D
    A -- "contact details removed" --> G[Gemini]
    A -- "reply text only" --> V[Azure AI Speech]
```

| Path | Contents |
|---|---|
| `server/app.js` | API routes and access rules |
| `server/sockets.js` | Who may join a call, and saving transcripts |
| `server/lib/` | Database, sessions, AI, emergency rules, demo data |
| `public/` | Interface in plain JavaScript modules, no build step |
| `tests/` | API, access control, calls, AI and database tests |

## The speaking face

The doctor is AI-generated (Google Flow) and labelled as AI on screen. Everything shown is unedited footage: a listening clip, and takes of him talking. Azure AI Speech returns the sound and its timing. `public/js/face.js` splits it into phrases and gives each one a stretch of talking footage of about the same length that starts and ends with his mouth closed. His lips follow the rhythm of the voice, not each single word. An earlier version pasted matching mouths onto one clip: the words matched better, but the face looked wrong.

The voice is optional. Without `SPEECH_REGION` and `SPEECH_RESOURCE_ID`, or when the free monthly amount runs out, the browser's own voice is used and he talks until it stops.

## Tests

```bash
npm test
```

They cover access between accounts, double booking, sessions, bad input, call privacy, emergency phrases, bad AI output and what the voice may say.

## Put it online

The live demo runs on Azure App Service's free Linux plan (F1) with Node 24:

- startup command `node server/index.js`, web sockets on, HTTPS only
- settings `NODE_ENV=production`, `DEMO_MODE=1`, `DEMO_RESET_HOURS=24`, `TRUST_PROXY=1`, `DATA_FILE=/tmp/medassist.db`
- voice: a free (F0) Speech resource with keys turned off. The app's managed identity has the role Cognitive Services Speech User, and `SPEECH_REGION` and `SPEECH_RESOURCE_ID` point to it

Demo data is temporary on purpose. `render.yaml` does the same on Render, which asks for a payment card even on its free plan.

For a non-demo install, leave `DEMO_MODE` at 0, use a lasting `DATA_FILE` and add doctors with `npm run add-doctor`. Read the [known limits](docs/SECURITY.md#known-limits) first.
