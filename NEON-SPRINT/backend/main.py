"""
NEON SPRINT - FastAPI Backend Server
====================================
Provides REST API endpoints for checking server health, saving completed
game scores to a JSON file, and retrieving the Top 20 leaderboard.
"""

from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from typing import List, Optional
from uuid import uuid4
import json

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

# File paths
BASE_DIR = Path(__file__).resolve().parent
SCORES_FILE = BASE_DIR / "scores.json"
FRONTEND_DIR = BASE_DIR.parent / "frontend"

# Thread lock prevents file corruption when multiple requests write at once
file_lock = Lock()

app = FastAPI(
    title="NEON SPRINT API",
    description="Backend leaderboard and score persistence API for NEON SPRINT.",
    version="1.0.0",
)

# Allow requests from VS Code Live Server, localhost, and local file origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


class ScoreCreate(BaseModel):
    """Schema for incoming POST /api/scores payloads."""

    player_name: str = Field(..., min_length=1, max_length=24)
    score: int = Field(..., ge=0, le=1_000_000)
    coins: int = Field(default=0, ge=0, le=50_000)

    @field_validator("player_name")
    @classmethod
    def clean_player_name(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if not cleaned:
            raise ValueError("Player name cannot be empty.")
        return cleaned[:24]


class ScoreEntry(BaseModel):
    """Schema representing a stored score record."""

    id: str
    player_name: str
    score: int
    coins: int
    created_at: str


def ensure_scores_file() -> None:
    """Create scores.json with an empty array if it does not exist."""
    if not SCORES_FILE.exists():
        SCORES_FILE.write_text("[]", encoding="utf-8")


def load_scores() -> List[dict]:
    """Read and sort scores descending from scores.json."""
    ensure_scores_file()
    try:
        raw = SCORES_FILE.read_text(encoding="utf-8").strip()
        data = json.loads(raw) if raw else []
        if not isinstance(data, list):
            return []
        return sorted(data, key=lambda item: (-int(item.get("score", 0)), item.get("created_at", "")))
    except (json.JSONDecodeError, OSError):
        return []


def save_scores(scores: List[dict]) -> None:
    """Write score records cleanly to scores.json."""
    SCORES_FILE.write_text(json.dumps(scores, indent=2), encoding="utf-8")


@app.get("/api/health")
def health_check():
    """Verify the FastAPI server is running and scores.json is readable."""
    with file_lock:
        scores = load_scores()
    return {
        "status": "ok",
        "service": "neon-sprint-api",
        "total_scores": len(scores),
    }


@app.get("/api/scores")
def get_leaderboard():
    """Return the top 20 highest scores."""
    with file_lock:
        scores = load_scores()
    return {
        "scores": scores[:20],
        "total": len(scores),
    }


@app.get("/api/scores/best")
def get_best_score():
    """Return the single highest recorded score."""
    with file_lock:
        scores = load_scores()
    if not scores:
        return {"best_score": 0, "holder": None}
    top = scores[0]
    return {
        "best_score": int(top.get("score", 0)),
        "holder": top.get("player_name"),
    }


@app.post("/api/scores", status_code=201)
def create_score(payload: ScoreCreate):
    """Validate and save a completed game run to scores.json."""
    new_entry = ScoreEntry(
        id=str(uuid4()),
        player_name=payload.player_name,
        score=payload.score,
        coins=payload.coins,
        created_at=datetime.now(timezone.utc).isoformat(),
    ).model_dump()

    try:
        with file_lock:
            scores = load_scores()
            scores.append(new_entry)
            scores.sort(key=lambda item: (-int(item.get("score", 0)), item.get("created_at", "")))
            # Keep up to 200 historical scores on disk
            scores = scores[:200]
            save_scores(scores)
            rank: Optional[int] = next(
                (idx + 1 for idx, item in enumerate(scores) if item["id"] == new_entry["id"]),
                None,
            )
            best_score = int(scores[0]["score"]) if scores else new_entry["score"]
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"Could not save score: {exc}") from exc

    return {
        **new_entry,
        "rank": rank,
        "best_score": best_score,
    }


# Serve the frontend folder directly if visited at http://127.0.0.1:8000/
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
