# ScholarChat

ScholarChat has a FastAPI backend backed by local PostgreSQL, a React web app, and an Expo SDK 58 mobile app. Frontend projects and their package manifests live under `frontend/`; backend settings, schemas, security, and routers live under `backend/app/`.

## Local configuration

Set `DATABASE_URL` to the local PostgreSQL database credentials, set a long random `JWT_SECRET`, and set `GEMINI_API_KEY` to enable document chat in the root `.env`. Keep `.env` local.

For a physical Android device, set `EXPO_PUBLIC_API_URL` in `frontend/mobile/.env.local` to your computer's LAN address, for example `http://192.168.1.20:8000`. The Android emulator uses `http://10.0.2.2:8000` by default. The web app defaults to `http://localhost:8000` and can override this in `frontend/web/.env.local` with `VITE_API_URL`.

## Start the local database and API

Start the PostgreSQL 18 Windows service, then apply migrations and run FastAPI from the repository root:

```sh
scholar\Scripts\python.exe -m alembic -c backend\alembic.ini upgrade head
scholar\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --env-file .env --host 0.0.0.0 --port 8000
```

PostgreSQL listens on port 5432 and FastAPI on port 8000. OpenAPI docs are at [http://localhost:8000/docs](http://localhost:8000/docs), and health is at [http://localhost:8000/health](http://localhost:8000/health).

## Run the web app

```sh
cd frontend/web
npm ci
npm run dev
```

## Run the Android app

```sh
cd frontend/mobile
npm install
npm run android
```

For a development server you can also run `npm start` and open the project in Expo Go or an Android development build. The mobile app stores JWT access tokens in Expo SecureStore.

## Schema changes

Change SQLAlchemy models in `backend/app/models.py`, then create and review an Alembic revision from the repository root:

```sh
scholar\Scripts\python.exe -m alembic -c backend\alembic.ini revision --autogenerate -m "describe schema change"
scholar\Scripts\python.exe -m alembic -c backend\alembic.ini upgrade head
```

