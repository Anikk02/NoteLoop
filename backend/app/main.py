import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from alembic import command
from alembic.config import Config
from .config import settings
from .db import engine
from .gemini_client import close_gemini_client
from .routers import auth, chat, data, documents, essays, live, study

logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(_: FastAPI):
    alembic_config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    logger.info("Applying pending database migrations")
    command.upgrade(alembic_config, "head")
    logger.info("Database migrations are current")
    try:
        yield
    finally:
        await close_gemini_client()

app = FastAPI(
    title="ScholarChat API",
    version="1.0.0",
    description="JWT-secured study planner, document library, and Gemini tutoring API.",
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(chat.router)
app.include_router(documents.router)
app.include_router(data.router)
app.include_router(live.router)
app.include_router(essays.router)
app.include_router(study.router)

@app.exception_handler(SQLAlchemyError)
async def database_error_handler(request: Request, exc: SQLAlchemyError):
    logger.exception("Database request failed on %s", request.url.path, exc_info=exc)
    return JSONResponse(
        status_code=503,
        content={"detail": "Database temporarily unavailable. Please retry shortly."},
        headers={"Retry-After": "2"},
    )

@app.get("/health", tags=["health"])
def health():
    return {"status": "ok"}

@app.get("/ready", tags=["health"])
def ready():
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return {"status": "ready", "database": "ok"}
