# NoteLoop

NoteLoop is a study workspace for the everyday academic loop: understand course material, prepare for assessments, keep coursework organized, and track progress over time. It is available as a web app and an Android app, backed by one FastAPI service and a PostgreSQL database.

The two clients share the same accounts, API, and study data, so items created on one device appear on the other. Both cover the full study workflow; the Android app adds native camera/gallery capture, scheduled local study reminders, and device text-to-speech, while the web app adds custom essay rubrics and in-browser speech synthesis.

## The problem

Students often split their study routine across PDF readers, notes, calendars, assignment lists, GPA spreadsheets, and AI tools. Information gets scattered, and planning a task is disconnected from actually studying for it.

## The solution

NoteLoop brings those common study activities into one account. Students can ask questions about their own course material, revise with generated practice, turn syllabi and photos into plans, listen to recaps, write and grade essays, plan assignments and classes, and track grades by program and semester.

## Features: what they do and how they work

### Accounts, profile, and language

- **Purpose:** Give each student one private workspace and personalize study tools.
- **How it works:** Students sign up with email and password (8+ characters) and can store name, course/major, country, occupation, and preferred language. Passwords are changed from the profile with the current password. Country selects the default GPA scale: USA (4.0) or India (10.0). Entering a course at sign-up creates an initial study program for the GPA Calculator, and later profile changes keep the primary program name and country in sync. Sign out is available from the web top bar and from Android Home and Profile.
- **Languages:** English, Hindi, and Bengali are supported as the preferred language. On both platforms, AI text answers, study generation, essay feedback, Syllabus to Plan, Snap to Solve, Audio Recap generation, and Voice Tutor are asked to respond in that language. On Android, many app labels and speech locales follow the setting as well (Planner, Timetable, and Notes remain in English). The web interface labels remain in English, but AI output and audio-recap voice selection follow the preference. Existing notes and evaluation history stay in their original language.
- **Android permissions:** The profile screen lists Microphone (Voice Tutor), Camera (Snap to Solve and photo import), and Notifications (task/class reminders), with buttons to request missing permissions or open system settings when access was permanently denied. Home also surfaces a shortcut when permissions are missing.

### Dashboard and Home

- **Web dashboard:** Summarizes document, open-task, note, and today's-class counts; shows upcoming deadlines, today's timetable, recent documents, and quick links to every tool.
- **Android Home:** Shows document and open-task totals, a "pick up where you left off" shortcut to the most recent document, the full tool grid, and the permission reminder.

### Study Chat and AI text tutor

- **Purpose:** Ask questions about a student's own course documents and keep the Q&A history.
- **How it works:** Upload a PDF or Word `.docx` file up to 25 MB. On Android the file goes to the backend, which extracts readable text (PDF or `.docx`) and stores the document in PostgreSQL under the owner's account. The web client currently accepts PDFs only: it extracts the text in the browser and saves the document through the API. Legacy `.doc`, encrypted PDFs, and image-only/scanned PDFs without a text layer are rejected. Questions are sent to the configured Gemini text model with the document's extracted text (up to 90,000 characters) and an instruction to answer only from that document and say when the answer is not present. Questions and answers are saved as per-document chat history. Suggested prompts start a conversation. AI features return a clear configuration error if `GEMINI_API_KEY` is missing.

### Voice Tutor (Gemini Live)

- **Purpose:** Let students talk through a document and hear spoken explanations grounded in that document.
- **How it works:** When a session starts, the backend verifies document ownership and creates a short-lived, single-use Gemini Live auth token tied to the selected document and the student's preferred language. The Gemini API key never leaves the backend; the client connects directly to Gemini Live with the ephemeral token. On Android the app captures microphone PCM and sends it through the supported `realtimeInput.audio` stream, plays returned audio through the speaker, shows live input/output transcripts, pauses the mic while the tutor speaks, and sends an end-of-audio signal when the student taps **Done speaking**. The web modal streams microphone PCM over WebSocket with Web Audio, pauses the mic while the tutor speaks, shows transcripts, and relies on the model's turn detection. Typed questions are supported while a session is active on both platforms. If the service returns text without audio, both clients fall back to device/browser text-to-speech. Sessions can be reconnected or ended, and microphone permission is required (web microphone access requires HTTPS or localhost). Voice sessions are not stored in the database.

### Planner

- **Purpose:** Keep assignments, deadlines, and study tasks in one prioritized list.
- **How it works:** Tasks store a title, optional course, optional due date, priority (low/medium/high), completion state, and optional reminder time. Both apps show open, done, and all-task views with open/completed/overdue counts; Android adds an Urgent view for high-priority tasks and tasks due within two days, and overdue/due-soon tasks are highlighted. Tasks can be added, marked complete or open, and deleted; there is no in-place task editor yet.
- **Reminders on Android:** A task can have a one-time local notification at a chosen date and time. The device schedules it when the task is saved, reschedules pending reminders when Planner loads, and cancels it when the task is completed or deleted. The web Planner does not set reminders. Reminders are local device notifications; there is no server push service.
- **Connections:** Syllabus to Plan can create tasks directly, and completed focus sessions can be linked to Planner tasks.

### Timetable

- **Purpose:** Keep recurring classes and labs visible across the week.
- **How it works:** Classes store title, weekday, start/end time, optional location, and a color. Web renders a Monday-Sunday weekly grid; Android renders a day-by-day agenda with a weekday selector. Classes can be added manually or imported by Syllabus to Plan, and existing classes can be deleted; neither client has an in-place class editor yet.
- **Reminders on Android:** Each class can have a weekly local notification at class start or 5, 10, 15, or 30 minutes before (or no reminder; the add form defaults to 10 minutes before). Reminders are rescheduled on load and cancelled when the class is removed. The web Timetable does not set reminders.

### Notes

- **Purpose:** A lightweight personal notebook and a destination for study output.
- **How it works:** Notes store a title, subject, free-text content, and pinned state. Both apps support creating, viewing, searching, pinning/unpinning, and deleting notes; pinned notes sort first. There is no note-editing screen yet: to change a note, create a new one and delete the old one. Notes also serve as study sources for Practice and Audio Recap. Audio Recap, Syllabus to Plan, Snap to Solve, and Essay & Email Grader can save their output into Notes so it is available alongside handwritten study notes.

### Practice and focus

- **Purpose:** Turn study material into active recall and protect time for focused work.
- **Flashcards:** Pick an uploaded document or note and generate a set of flashcards (12 by default; the API accepts 4-40). Cards are stored server-side with spaced-repetition fields. Students reveal the answer and rate it **Again**, **Hard**, **Good**, or **Easy**; ratings update the interval, repetition count, and ease factor, and cards resurface when due.
- **Practice quiz:** Generate a 10-question quiz from a document or note. The backend mixes multiple-choice, short-answer, and true/false questions with correct answers and explanations; the app checks answers and reports the session score.
- **Focus timer:** A task-linked Pomodoro-style timer with focus and break modes. Web uses fixed 25-minute focus and 5-minute break sessions; Android defaults to 25/5 and lets the student set the duration (1-120 minutes). Completed sessions are logged to the backend with their type and duration, and focus minutes are totaled per Planner task. On Android, completion is announced with text-to-speech; web sends a browser notification when permission is granted.

### Essay & Email Grader

- **Purpose:** Give rubric-based writing feedback on academic essays and professional emails.
- **How it works:** Students choose Essay or Email mode, paste the text, and optionally add a title/subject. On web they also select from the rubric library; Android uses a fixed 100-point rubric for each mode. The backend asks Gemini to score each criterion, explain each score, list strengths and improvements, and return an overall score normalized out of 100. Evaluations (text, rubric, scores, word count, feedback) are saved as history.
- **Rubrics:** Web includes built-in Standard Academic (100), IELTS Writing Task 2, TOEFL Independent Essay, Professional Email (100), and Professor / Academic Outreach rubrics, plus a custom-rubric builder saved per user. Android uses the Standard Academic or Professional Email 100-point rubric automatically based on the selected mode. Any result's improvement list can be saved to Notes as a writing checklist.

### GPA Calculator

- **Purpose:** Track course grades and understand semester and cumulative performance.
- **How it works:** Records are organized as **program -> semester -> subject**. Each program is tied to a country scale (USA 4.0 or India 10.0; new programs use the profile country), and each subject stores credits and a letter grade. The web calculator uses the selected program's country scale, while Android uses its active country scale (initialized from the profile country and updated when a program is selected or created). NoteLoop calculates a credit-weighted GPA per semester and a cumulative CGPA for the selected program. Existing subjects and semesters stay separated by program.
- **Grade points:** USA uses A+/A = 4.0, A- = 3.7, B+ = 3.3, B = 3.0, B- = 2.7, C+ = 2.3, C = 2.0, C- = 1.7, D+ = 1.3, D = 1.0, F = 0. India uses O = 10, A+ = 9, A = 8, B+ = 7, B = 6, C = 5, P = 4, F = 0. Institutions can use different policies, so students should verify their institution's official conversion.

### Audio Recap

- **Purpose:** Turn study material into a short spoken summary for listening and revision.
- **How it works:** Choose a document or note, or attach a photo of a whiteboard, slide, or notes page (JPG, PNG, or WebP under 8 MB). Gemini generates a compact, roughly 1-2 minute summary in the student's preferred language; photo recaps also get a descriptive title. The client reads the summary aloud at normal speed using browser speech synthesis on web or `expo-speech` on Android, with Play/Stop controls. Android chooses the speech locale by detecting Bengali, Hindi, or Latin (English) script in the summary and falls back to the selected speech locale; web detects Bengali or Hindi script and otherwise falls back to the preferred language (or US English). Speech is synthesized on demand rather than saved as an audio file, so non-English playback depends on the device/browser having a Hindi or Bengali voice installed. The summary can be saved to Notes.

### Syllabus to Plan

- **Purpose:** Convert a syllabus or class schedule into usable Planner tasks and Timetable classes without retyping.
- **How it works:** Upload a document or take/choose a photo of a syllabus handout, notice board, whiteboard, or timetable. Gemini extracts only explicitly stated deadlines/exams and recurring class meetings, using ISO dates and 24-hour times; if a year is omitted, it uses the next future occurrence. Students preview the extracted items, then add tasks to Planner and classes to Timetable in one step, or save the extracted details to Notes. Imported tasks and classes can be completed/removed through their normal screens, but neither client has an in-place editor. Imported items start with no reminders; Android reminders are only set while adding a new task or class, so to add a reminder to an imported class, delete it and add it again in the Android timetable.

### Snap to Solve

- **Purpose:** Get a readable explanation for a photographed problem, equation, diagram, or set of board notes.
- **How it works:** Take a photo or choose an image (JPG, PNG, or WebP under 8 MB). Gemini reads the image, transcribes the relevant working, and returns a step-by-step explanation using plain readable math and formatting, noting anything it cannot read. The explanation can be saved to Notes.

## How the system fits together

| Component | Responsibility |
| --- | --- |
| Web app | React single-page app for all study tools; browser PDF text extraction, Web Audio/WebSocket voice sessions, browser speech synthesis, optional browser notifications. |
| Android app | Expo/React Native client for the same tools with native file picker, camera/image picker, microphone streaming, local notifications, local text-to-speech, and SecureStore token storage. |
| FastAPI backend | Auth, ownership checks, document/image validation and extraction, AI orchestration, rubric and study logic, and generic owner-scoped CRUD for study records. |
| PostgreSQL | Source of truth for accounts, documents, chat history, tasks, classes, notes, rubrics, essay evaluations, GPA records, flashcards, focus sessions, and chat data. |
| Google Gemini | Text/vision generation for chat, study tools, image solving, syllabus parsing, audio-recap text, and essay grading; Gemini Live provides real-time audio tutoring. |

**AI boundaries:** Browser and mobile clients never receive `GEMINI_API_KEY`. Text and image AI calls go through FastAPI; Voice Tutor receives only a short-lived Gemini Live token scoped to the requested model and session. API routes enforce ownership so one account cannot read or modify another account's documents, chats, tasks, notes, evaluations, or GPA records.

**Data limits and AI behavior:** Uploads are capped at 25 MB and photo payloads at 8 MB. Prompts use bounded excerpts of long material (chat up to 90,000 characters, study generation up to 70,000, Voice Tutor up to 60,000), so very long documents are only partly visible to the AI. AI answers, generated questions, rubrics, extracted dates, and transcripts can be wrong or incomplete and should be checked against the original source.

## Typical workflow

1. Create an account, set the study profile (country/GPA scale and preferred language), and note the Android permissions needed for voice, photos, and reminders.
2. Open Study Chat, upload a syllabus or course reading, and use Syllabus to Plan to load deadlines and classes into Planner and Timetable.
3. Ask questions in Study Chat or start Voice Tutor for spoken Q&A. Photograph handwritten problems with Snap to Solve, and generate Audio Recap for revision while commuting or doing chores.
4. Save useful output to Notes, generate flashcards and quizzes from documents or notes, and run focus sessions linked to Planner tasks.
5. Draft an essay or email in the Essay & Email Grader for rubric feedback and a saved improvement checklist; track grades by program and semester in the GPA Calculator.

## Technology

| Part | Technology |
| --- | --- |
| Web | React 18, TypeScript, Vite, Tailwind CSS, React Router 7, pdfjs-dist, Web Audio/WebSocket, Web Speech API |
| Android | React Native 0.88, React 19, Expo SDK 58, Expo Router, expo-audio, expo-document-picker, expo-image-picker, expo-notifications, expo-secure-store, expo-speech, expo-file-system |
| API | Python, FastAPI, Uvicorn, Pydantic Settings, httpx, google-genai, pypdf, zipfile/XML parsing |
| Database | PostgreSQL through SQLAlchemy 2 and Psycopg 3 |
| Schema changes | Alembic migrations, applied automatically during FastAPI startup |
| Authentication | JWT access tokens and Argon2 password hashes |
| AI | Google Gemini API for text/vision features and Gemini Live for real-time voice tutoring |

## Repository layout

```text
backend/
  app/
    main.py              FastAPI app, startup migrations, health checks, CORS
    config.py            Environment settings and model defaults
    models.py            SQLAlchemy models
    schemas.py           Request schemas
    language.py          Preferred-language instructions for Gemini
    routers/
      auth.py            Sign-up, sign-in, profile, password
      documents.py       PDF/DOCX upload and text extraction
      chat.py            Document-grounded text chat
      live.py            Gemini Live ephemeral session tokens
      study.py           Flashcards, quizzes, recaps, syllabus, image solving, focus logs
      essays.py          Essay/email grading
      data.py            Owner-scoped CRUD API for study tables
  alembic/               Database migrations
  requirements.txt
frontend/
  web/                   Browser application (React + Vite)
    src/pages/           Dashboard and feature pages
    src/components/      Voice tutor modal, layout, formatting, modals
    src/lib/             API client, auth, GPA helpers, rubric presets
  mobile/                Expo mobile application
    app/                 Expo Router screens (study chat, tutor, planner, etc.)
    components/          Shared UI components
    lib/                 API client, auth, i18n, local reminders
    app.json             Expo config, permissions, native plugins
    eas.json             EAS Android build profiles
.env.example             Backend environment template
```

## Run locally on Windows

### Requirements

- Python 3.13 recommended
- Node.js 22.13 or newer for the Expo SDK 58 app
- PostgreSQL running locally, or a hosted PostgreSQL database
- For Android: an installed NoteLoop development build (the project uses Expo dev client; see `frontend/mobile/eas.json` for EAS build profiles), plus a phone on the same network as the computer when using LAN mode

### Configure the backend

Create a root `.env` from `.env.example` and set at least:

```dotenv
DATABASE_URL=postgresql+psycopg://postgres:YOUR_PASSWORD@127.0.0.1:5432/scholar
JWT_SECRET=replace-with-a-long-random-secret
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://192.168.1.6:5173
GEMINI_API_KEY=your-gemini-api-key
```

Optional model settings default to:

```dotenv
GEMINI_MODEL=gemini-3-flash-preview
GEMINI_LIVE_MODEL=gemini-4-live
```

Use your real local database username, password, and database name. Keep `.env` out of Git. `GEMINI_API_KEY` is required for Gemini-powered features; without it, accounts, Planner, Timetable, Notes, and GPA Calculator still work, while AI endpoints return a clear configuration error.

Start the backend from the repository root using the existing `scholar` virtual environment:

```powershell
.\scholar\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8010
```

At startup, FastAPI runs `alembic upgrade head` and applies pending migrations before serving requests. If a migration or database connection fails, startup fails rather than serving an incompatible schema. Keep one backend worker while startup migrations run; multiple workers can race to migrate.

Useful endpoints:

- API docs: `http://localhost:8010/docs`
- Liveness: `http://localhost:8010/health`
- Database readiness: `http://localhost:8010/ready`

### Run the web app

In a separate terminal:

```powershell
cd frontend/web
npm ci
npm run dev
```

The client code falls back to `http://localhost:8000` when `VITE_API_URL` is unset. If the backend runs on port 8010 as shown above, create `frontend/web/.env.local`:

```dotenv
VITE_API_URL=http://localhost:8010
```

For a deployed website, set `VITE_API_URL` to the public HTTPS URL of the deployed FastAPI service and add the exact website origin to the backend's `CORS_ORIGINS` setting. Voice Tutor needs microphone access, which browsers allow on HTTPS or localhost.

### Run the Android app

Set the API base URL in `frontend/mobile/.env.local` to an address reachable from the phone:

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.1.6:8010
```

Replace `192.168.1.6` with the computer's current Wi-Fi IPv4 address. A physical phone cannot use the computer's `localhost`. The phone and computer need to be on the same Wi-Fi for LAN mode, and the firewall must allow the backend and Metro through the private network. Without `EXPO_PUBLIC_API_URL`, the app falls back to `http://10.0.2.2:8000`, which is intended for the Android emulator.

Then start Metro:

```powershell
cd frontend/mobile
npm ci
npx expo start --dev-client --lan
```

Open the fresh QR code with the installed NoteLoop development build. If LAN discovery is blocked, try `npx expo start --dev-client --tunnel`; tunneling carries Metro traffic, but the API URL must still be reachable by the phone. Configure the `.env.local` API URL before starting Metro, since Expo embeds `EXPO_PUBLIC_*` values into the app bundle.

## Database migrations

Migrations are applied automatically when the backend starts. To create a migration after changing SQLAlchemy models, run from the repository root:

```powershell
.\scholar\Scripts\python.exe -m alembic -c backend\alembic.ini revision --autogenerate -m "describe the schema change"
```

Review the generated migration before committing it. Normal backend startup applies it with `upgrade head`.

## Deployment notes

- Deploy the web app and FastAPI API as separate services. Static hosting such as Vercel can serve the Vite build; it does not run the Python API.
- Configure `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, and `CORS_ORIGINS` as backend service secrets/settings. Set `GEMINI_MODEL` and `GEMINI_LIVE_MODEL` if you need to override the defaults.
- Use a hosted PostgreSQL connection string for production. Do not place database credentials or Gemini secrets in web or mobile environment variables.
- Set `CORS_ORIGINS` to the deployed web origin, for example `https://your-site.example`. Native Android requests do not use browser CORS, but still need a reachable API URL.
- Run a single FastAPI worker while migrations execute on startup. If the service needs multiple workers or instances, move migrations into a serialized release/deploy step before increasing worker count.
- Serve the deployed web app over HTTPS so microphone access and Voice Tutor work, and make sure the API host is reachable from both browsers and phones.
- Voice Tutor requires outbound WebSocket access to Gemini Live from the browser/device and Gemini Live access on the backend key. The web Audio Recap uses the browser/system speech voices installed on the user's device; non-English playback needs a matching Hindi or Bengali voice.
- For EAS Android development builds, use the configuration in `frontend/mobile/eas.json`. The current EAS profiles point the app at the deployed API (`https://noteloop-ixcc.onrender.com`); update that URL if the backend host changes. Development-build artifacts still need a running Metro server to load development JavaScript, while the backend runs separately.

## Security, data, and limitations

- Passwords are stored as Argon2 hashes; API sessions use JWT access tokens. The Android app stores its token in SecureStore; the web app stores it in browser local storage.
- AI keys belong only in backend environment settings. The mobile and web clients call FastAPI rather than receiving the Gemini key. Voice Tutor receives only an ephemeral, single-use Gemini Live token.
- Documents and images submitted to AI features, study text used for generation, essay drafts, and live voice/mic audio are sent to Google Gemini as needed to fulfill those requests. Do not upload sensitive material you are not permitted to share with that service.
- AI output is assistive, not authoritative: PDF extraction and AI answers depend on document quality, image legibility, and available text. Review important academic answers, extracted deadlines, grades, and feedback against the source material.
- Uploaded PDFs/DOCX files must contain readable text; there is no OCR step for scanned PDFs. Photo tools accept JPG/PNG/WebP images under 8 MB and may mention unreadable areas instead of guessing.
- Audio Recap uses the device/browser text-to-speech engine and does not create a downloadable audio file. Android reminders and browser notifications are scheduled locally and depend on device permissions; reminders are currently configurable only in the Android app.
- GPA calculations use the built-in USA 4.0 and India 10-point mappings. Official calculations remain subject to the grading rules of the student's university or program.
