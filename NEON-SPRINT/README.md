# NEON SPRINT — 2D Endless Runner

A futuristic 2D Endless Runner built with **HTML5 Canvas**, **CSS3**, **Vanilla JavaScript**, and a **Python FastAPI** leaderboard backend.

## Project Folder Structure

```text
NEON-SPRINT/
├── frontend/
│   ├── index.html          # Game screens & layout (Menu, HUD, Game Over, Leaderboard)
│   ├── style.css           # Midnight blue + neon cyan/green/orange styling
│   ├── game.js             # 60fps Canvas game loop, physics, audio, and API fetch()
│   └── assets/
│       ├── images/logo.svg # Vector emblem
│       ├── sounds/         # Procedural Web Audio API documentation
│       └── animations/     # Procedural Canvas animation documentation
├── backend/
│   ├── main.py             # FastAPI REST API (/api/health, /api/scores, /api/scores/best)
│   ├── requirements.txt    # Python dependencies
│   └── scores.json         # Persistent JSON leaderboard store
├── README.md
└── .gitignore
```

## Windows Setup & Run Commands (VS Code + Chrome)

### 1. Start the Python FastAPI Backend

Open the `NEON-SPRINT` folder in **VS Code**, open the integrated terminal (`Ctrl + ~`), and run:

```powershell
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Verify the backend is running by opening `http://127.0.0.1:8000/api/health` in Chrome.

### 2. Run the Frontend

You have two easy options:
- **Option A (FastAPI Built-in Server):** Simply open `http://127.0.0.1:8000/` in Google Chrome!
- **Option B (VS Code Live Server):** Right-click `frontend/index.html` in VS Code and select **Open with Live Server**. It will automatically connect to the FastAPI backend on port `8000` (and gracefully falls back to `localStorage` if the backend is offline).

## Controls

- **Jump / Double Jump:** `Space`, `Up Arrow`, `W`, Mouse Click, or Tap
- **Pause / Resume:** `P` or `Escape`
