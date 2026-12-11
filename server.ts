import express from "express";
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import JSZip from "jszip";

interface ScoreRecord {
  id: string;
  player_name: string;
  score: number;
  coins: number;
  created_at: string;
}

const PORT = 3000;
const WORKSPACE_ROOT = process.cwd();
const NEON_SPRINT_DIR = path.join(WORKSPACE_ROOT, "NEON-SPRINT");
const SCORES_FILE = path.join(NEON_SPRINT_DIR, "backend", "scores.json");

function ensureScoresFile(): void {
  const dir = path.dirname(SCORES_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(SCORES_FILE)) {
    fs.writeFileSync(SCORES_FILE, "[]", "utf-8");
  }
}

function loadScores(): ScoreRecord[] {
  ensureScoresFile();
  try {
    const raw = fs.readFileSync(SCORES_FILE, "utf-8").trim();
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is ScoreRecord => typeof item?.score === "number")
      .sort((a, b) => b.score - a.score || a.created_at.localeCompare(b.created_at));
  } catch {
    return [];
  }
}

function saveScores(scores: ScoreRecord[]): void {
  ensureScoresFile();
  fs.writeFileSync(SCORES_FILE, JSON.stringify(scores, null, 2), "utf-8");
}

function addDirectoryToZip(zip: JSZip, dirPath: string, zipFolder: string): void {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === "__pycache__" || entry.name === "venv" || entry.name === ".venv") {
      continue;
    }
    const fullPath = path.join(dirPath, entry.name);
    const relativeZipPath = zipFolder ? `${zipFolder}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      addDirectoryToZip(zip, fullPath, relativeZipPath);
    } else if (entry.isFile()) {
      zip.file(relativeZipPath, fs.readFileSync(fullPath));
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    const scores = loadScores();
    res.json({
      status: "ok",
      service: "neon-sprint-api",
      total_scores: scores.length,
    });
  });

  app.get("/api/scores", (_req, res) => {
    const scores = loadScores();
    res.json({
      scores: scores.slice(0, 20),
      total: scores.length,
    });
  });

  app.get("/api/scores/best", (_req, res) => {
    const scores = loadScores();
    if (scores.length === 0) {
      res.json({ best_score: 0, holder: null });
      return;
    }
    res.json({
      best_score: scores[0].score,
      holder: scores[0].player_name,
    });
  });

  app.post("/api/scores", (req, res) => {
    const rawName = typeof req.body?.player_name === "string" ? req.body.player_name : "";
    const playerName = rawName.trim().replace(/\s+/g, " ").slice(0, 24);
    const score = Number(req.body?.score);
    const coins = Number(req.body?.coins ?? 0);

    if (!playerName) {
      res.status(400).json({ detail: "Player name is required." });
      return;
    }
    if (!Number.isInteger(score) || score < 0 || score > 1_000_000) {
      res.status(400).json({ detail: "Score must be an integer between 0 and 1,000,000." });
      return;
    }
    if (!Number.isInteger(coins) || coins < 0 || coins > 50_000) {
      res.status(400).json({ detail: "Coins must be an integer between 0 and 50,000." });
      return;
    }

    const newEntry: ScoreRecord = {
      id: randomUUID(),
      player_name: playerName,
      score,
      coins,
      created_at: new Date().toISOString(),
    };

    const scores = loadScores();
    scores.push(newEntry);
    scores.sort((a, b) => b.score - a.score || a.created_at.localeCompare(b.created_at));
    const trimmed = scores.slice(0, 200);
    saveScores(trimmed);

    const rankIndex = trimmed.findIndex((item) => item.id === newEntry.id);
    res.status(201).json({
      ...newEntry,
      rank: rankIndex >= 0 ? rankIndex + 1 : null,
      best_score: trimmed[0]?.score ?? score,
    });
  });

  app.get("/api/download-zip", async (_req, res) => {
    try {
      if (!fs.existsSync(NEON_SPRINT_DIR)) {
        res.status(404).json({ detail: "NEON-SPRINT project directory not found." });
        return;
      }
      const zip = new JSZip();
      addDirectoryToZip(zip, NEON_SPRINT_DIR, "NEON-SPRINT");
      const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", 'attachment; filename="NEON-SPRINT.zip"');
      res.send(buffer);
    } catch (error) {
      res.status(500).json({ detail: `Failed to generate ZIP: ${String(error)}` });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(WORKSPACE_ROOT, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`NEON SPRINT server listening on http://localhost:${PORT}`);
  });
}

startServer();
