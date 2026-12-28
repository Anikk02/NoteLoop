# NoteLoop

NoteLoop is a study workspace for the everyday academic loop: understand course material, prepare for assessments, keep coursework organized, and track progress over time. It is available as a web app and an Android app, backed by one FastAPI service and a PostgreSQL database.

## The problem

Students often split their study routine across PDF readers, notes, calendars, assignment lists, GPA spreadsheets, and AI tools. Information gets scattered, and planning a task is disconnected from actually studying for it.

## The solution

NoteLoop brings those common study activities into one account. Students can ask questions about their own PDF material, revise with generated practice, plan assignments and class schedules, keep notes, focus on tasks, and track grades by program and semester. Web and mobile use the same API and account data.

## What NoteLoop does

- **Study Chat:** upload course PDFs, ask questions grounded in the uploaded material, and review answers with relevant source passages.
- **AI Tutor:** use text chat for written questions and a separate Gemini Live voice tutor for spoken questions and spoken explanations.
- **Planner:** save assignments and study tasks with due dates, course labels, and priorities.
- **Timetable:** organize recurring classes with days, times, locations, colors, and reminders.
- **Notes:** create and organize personal study notes.
- **Practice and focus:** create revision material from study sources, review flashcards with spaced-repetition scheduling, generate quizzes, and run focus sessions associated with planner tasks.
- **Essay Grader:** submit an essay for rubric-based feedback and a score out of 100.
- **GPA Calculator:** organize a student's records as **program → semester → subjects**. Each subject has credits and a grade; NoteLoop calculates semester GPA and program CGPA. The USA uses a 4.0 grade-point mapping and India uses a 10-point mapping. Institutions can use different grading policies, so students should verify their institution's official grade conversion.
- **Profile:** manage name, course/program, country, occupation, and password. Country selects the default GPA scale for programs.

## Typical workflow

1. Create an account and add student details, including country and course/program.
2. Open Study Chat, upload a PDF, and ask questions about its content. Use text chat for written explanations or open the voice tutor for spoken Q&A.
3. Save notes, make practice material, and associate focus sessions with planner tasks.
4. Add classes to the timetable and set reminders. Keep assignment due dates and priorities in the planner.
5. In GPA Calculator, select a program, add semesters, and enter each subject's credits and grade. Review the semester GPA and cumulative program CGPA.

## Technology

| Part | Technology |
| --- | --- |
| Web | React 18, TypeScript, Vite, Tailwind CSS, React Router |
| Android | React Native, Expo SDK 58, Expo Router, Expo SecureStore, Expo Notifications |
| API | Python, FastAPI, Uvicorn, Pydantic Settings |
| Database | PostgreSQL through SQLAlchemy 2 and Psycopg 3 |
| Schema changes | Alembic migrations, applied automatically during FastAPI startup |
| Authentication | JWT access tokens and Argon2 password hashes |
| AI | Google Gemini API for text features and Gemini Live for voice tutoring |

## Repository layout

```text
backend/
  app/                 FastAPI application, models, settings, routers
  alembic/             Database migrations
  requirements.txt
frontend/
  web/                 Browser application
  mobile/              Expo Android application
.env.example           Backend environment template
```

## Run locally on Windows

### Requirements

- Python 3.13 recommended
- Node.js 22.13 or newer for the Expo SDK 58 app
- PostgreSQL running locally, or a hosted PostgreSQL database
- For the Android app: an installed NoteLoop development build or Expo Go, and a phone connected to the same network as the computer when using LAN mode

### Configure the backend

Create a root `.env` from `.env.example` and set at least:

```dotenv
DATABASE_URL=postgresql+psycopg://postgres:YOUR_PASSWORD@127.0.0.1:5432/scholar
JWT_SECRET=replace-with-a-long-random-secret
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://192.168.1.6:5173
GEMINI_API_KEY=your-gemini-api-key
```

Use your real local database username, password, and database name. Keep `.env` out of Git. `GEMINI_API_KEY` is required for Gemini-powered features.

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

The web app uses `http://localhost:8010` by default for the API. To override it, create `frontend/web/.env.local`:

```dotenv
VITE_API_URL=http://localhost:8010
```

For a deployed website, set `VITE_API_URL` to the public HTTPS URL of the deployed FastAPI service and add the exact website origin to the backend's `CORS_ORIGINS` setting.

### Run the Android app

Set the API base URL in `frontend/mobile/.env.local` to an address reachable from the phone:

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.1.6:8010
```

Replace `192.168.1.6` with the computer's current Wi-Fi IPv4 address. A physical phone cannot use the computer's `localhost`. The phone and computer need to be on the same Wi-Fi for LAN mode, and the firewall must allow the backend and Metro through the private network.

Then start Metro:

```powershell
cd frontend/mobile
npm ci
npx expo start --dev-client --lan
```

Open the fresh QR code with the installed NoteLoop development build. If LAN discovery is blocked, try `npx expo start --dev-client --tunnel`; tunneling carries Metro traffic, but the API URL must still be reachable by the phone.

## Database migrations

Migrations are applied automatically when the backend starts. To create a migration after changing SQLAlchemy models, run from the repository root:

```powershell
.\scholar\Scripts\python.exe -m alembic -c backend\alembic.ini revision --autogenerate -m "describe the schema change"
```

Review the generated migration before committing it. Normal backend startup applies it with `upgrade head`.

## Deployment notes

- Deploy the web app and FastAPI API as separate services. Static hosting such as Vercel can serve the Vite build; it does not run the Python API.
- Configure `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, and `CORS_ORIGINS` as backend service secrets/settings.
- Use a hosted PostgreSQL connection string for production. Do not place database credentials or Gemini secrets in web or mobile environment variables.
- Set `CORS_ORIGINS` to the deployed web origin, for example `https://your-site.example`. Native Android requests do not use browser CORS, but still need a reachable API URL.
- Run a single FastAPI worker while migrations execute on startup. If the service needs multiple workers or instances, move migrations into a serialized release/deploy step before increasing worker count.
- For EAS Android development builds, use the configuration in `frontend/mobile/eas.json`; an EAS build artifact is separate from the backend and still needs a running Metro server to load development JavaScript.

## Security and data notes

- Passwords are stored as Argon2 hashes; API sessions use JWT access tokens.
- AI keys belong only in backend environment settings. The mobile and web clients call FastAPI rather than receiving the Gemini key.
- PDF extraction and AI answers can depend on document quality and available text. Review important academic answers against the source material.
- GPA conversions are configurable mappings intended for planning. Official calculations remain subject to the grading rules of the student's university or program.
