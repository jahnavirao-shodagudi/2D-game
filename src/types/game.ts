export type GameScreen = "MENU" | "PLAYING" | "PAUSED" | "GAME_OVER" | "LEADERBOARD" | "GUIDE";

export interface ScoreEntry {
  id: string;
  player_name: string;
  score: number;
  coins: number;
  created_at: string;
  rank?: number | null;
}

export interface HudSnapshot {
  score: number;
  coins: number;
  bestScore: number;
  speedMultiplier: number;
  difficultyLabel: string;
}

export interface RunSummary {
  finalScore: number;
  bestScore: number;
  coins: number;
  peakMultiplier: number;
  isNewBest: boolean;
}
