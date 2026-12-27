from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .config import settings
from .routers import auth, chat, data, essays, live, study

app = FastAPI(
    title="ScholarChat API",
    version="1.0.0",
    description="JWT-secured study planner, document library, and Gemini tutoring API.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(chat.router)
app.include_router(data.router)
app.include_router(live.router)
app.include_router(essays.router)
app.include_router(study.router)

@app.get("/health", tags=["health"])
def health():
    return {"status": "ok"}
