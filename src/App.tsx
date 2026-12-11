import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { NeonSprintEngine } from "./engine/NeonSprintCanvas";
import { soundFX } from "./engine/soundFx";
import { LeaderboardPanel } from "./components/LeaderboardPanel";
import { BeginnerGuidePanel } from "./components/BeginnerGuidePanel";
import type { GameScreen, HudSnapshot, RunSummary, ScoreEntry } from "./types/game";

const STORAGE_KEYS = {
  BEST_SCORE: "neon_sprint_best_score",
  PLAYER_NAME: "neon_sprint_player_name",
  LOCAL_SCORES: "neon_sprint_local_scores",
};

function getInitialBestScore(): number {
  const raw = localStorage.getItem(STORAGE_KEYS.BEST_SCORE);
  const parsed = raw ? parseInt(raw, 10) : 0;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<NeonSprintEngine | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [screen, setScreen] = useState<GameScreen>("MENU");
  const screenRef = useRef<GameScreen>("MENU");

  const [playerName, setPlayerName] = useState<string>(
    () => localStorage.getItem(STORAGE_KEYS.PLAYER_NAME) || "Runner"
  );
  const playerNameRef = useRef<string>(playerName);

  const [muted, setMuted] = useState<boolean>(() => soundFX.isMuted());
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    score: 0,
    coins: 0,
    bestScore: getInitialBestScore(),
    speedMultiplier: 1.0,
    difficultyLabel: "Cruising",
  }));

  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [saveStatus, setSaveStatus] = useState<string>("");
  const [latestScoreId, setLatestScoreId] = useState<string | null>(null);

  const [leaderboard, setLeaderboard] = useState<ScoreEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState<boolean>(false);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    playerNameRef.current = playerName;
  }, [playerName]);

  const submitScore = useCallback(async (run: RunSummary) => {
    const cleanName = playerNameRef.current.trim().slice(0, 18) || "Runner";
    const localRecord: ScoreEntry = {
      id: `local-${Date.now()}`,
      player_name: cleanName,
      score: run.finalScore,
      coins: run.coins,
      created_at: new Date().toISOString(),
    };

    try {
      const existing: ScoreEntry[] = JSON.parse(
        localStorage.getItem(STORAGE_KEYS.LOCAL_SCORES) || "[]"
      );
      existing.push(localRecord);
      existing.sort((a, b) => b.score - a.score);
      localStorage.setItem(STORAGE_KEYS.LOCAL_SCORES, JSON.stringify(existing.slice(0, 20)));
    } catch {
      // Ignore storage quota issues
    }

    setSaveStatus("Saving score to leaderboard...");
    try {
      const response = await fetch("/api/scores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          player_name: cleanName,
          score: run.finalScore,
          coins: run.coins,
        }),
      });
      if (!response.ok) throw new Error("Save failed");
      const saved = (await response.json()) as ScoreEntry;
      setBackendOnline(true);
      setLatestScoreId(saved.id);
      setSaveStatus(
        saved.rank ? `Saved to leaderboard (Rank #${saved.rank})` : "Score saved to leaderboard."
      );
    } catch {
      setBackendOnline(false);
      setSaveStatus("Backend offline — score saved locally in browser.");
    }
  }, []);

  const handleGameOver = useCallback(
    (run: RunSummary) => {
      if (run.isNewBest) {
        localStorage.setItem(STORAGE_KEYS.BEST_SCORE, String(run.bestScore));
      }
      setSummary(run);
      setHud((prev) => ({ ...prev, bestScore: run.bestScore }));
      setScreen("GAME_OVER");
      void submitScore(run);
    },
    [submitScore]
  );

  // Initialize Canvas Engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new NeonSprintEngine(
      canvas,
      getInitialBestScore(),
      (snapshot) => setHud(snapshot),
      handleGameOver
    );
    engineRef.current = engine;
    engine.startLoop();

    return () => {
      engine.stopLoop();
      engineRef.current = null;
    };
  }, [handleGameOver]);

  // Check API health & best score on mount
  useEffect(() => {
    let active = true;
    async function initBackend() {
      try {
        const healthRes = await fetch("/api/health");
        if (!healthRes.ok) throw new Error("Offline");
        if (!active) return;
        setBackendOnline(true);

        const bestRes = await fetch("/api/scores/best");
        if (bestRes.ok) {
          const data = (await bestRes.json()) as { best_score?: number };
          if (typeof data.best_score === "number" && active) {
            const currentLocal = getInitialBestScore();
            const highest = Math.max(currentLocal, data.best_score);
            localStorage.setItem(STORAGE_KEYS.BEST_SCORE, String(highest));
            engineRef.current?.setBestScore(highest);
            setHud((prev) => ({ ...prev, bestScore: highest }));
          }
        }
      } catch {
        if (active) setBackendOnline(false);
      }
    }
    void initBackend();
    return () => {
      active = false;
    };
  }, []);

  const startGame = useCallback(() => {
    const cleanName = playerNameRef.current.trim().slice(0, 18) || "Runner";
    setPlayerName(cleanName);
    localStorage.setItem(STORAGE_KEYS.PLAYER_NAME, cleanName);
    setLatestScoreId(null);
    setScreen("PLAYING");
    engineRef.current?.startRun();
  }, []);

  const togglePause = useCallback(() => {
    if (screenRef.current === "PLAYING") {
      engineRef.current?.pause();
      setScreen("PAUSED");
    } else if (screenRef.current === "PAUSED") {
      engineRef.current?.resume();
      setScreen("PLAYING");
    }
  }, []);

  const goToMenu = useCallback(() => {
    engineRef.current?.setAmbient();
    setScreen("MENU");
  }, []);

  const openLeaderboard = useCallback(async () => {
    setScreen("LEADERBOARD");
    setLeaderboardLoading(true);
    try {
      const res = await fetch("/api/scores");
      if (!res.ok) throw new Error("Failed");
      const data = (await res.json()) as { scores?: ScoreEntry[] };
      setBackendOnline(true);
      setLeaderboard(Array.isArray(data.scores) ? data.scores : []);
    } catch {
      setBackendOnline(false);
      try {
        const localRows: ScoreEntry[] = JSON.parse(
          localStorage.getItem(STORAGE_KEYS.LOCAL_SCORES) || "[]"
        );
        setLeaderboard(localRows);
      } catch {
        setLeaderboard([]);
      }
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  const toggleSound = useCallback(() => {
    const next = !muted;
    soundFX.setMuted(next);
    setMuted(next);
  }, [muted]);

  // Keyboard Controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
        if (document.activeElement === nameInputRef.current) return;
        e.preventDefault();
        if (screenRef.current === "PLAYING") {
          engineRef.current?.jump();
        } else if (screenRef.current === "PAUSED" && e.code === "Space") {
          togglePause();
        }
      } else if (e.code === "KeyP" || e.code === "Escape") {
        if (screenRef.current === "PLAYING" || screenRef.current === "PAUSED") {
          togglePause();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [togglePause]);

  return (
    <div className="flex flex-col h-dvh w-screen overflow-hidden bg-[#060B19] text-[#F0F6FF]">
      {/* Top Bar Contract: 3 Clean Zones */}
      <header className="flex items-center justify-between gap-8 px-5 sm:px-8 py-3 border-b border-sky-400/20 bg-[#060B19]/95 shrink-0">
        <a
          href="#menu"
          onClick={(e) => {
            e.preventDefault();
            goToMenu();
          }}
          className="font-[var(--font-display)] text-xl font-extrabold tracking-wide text-[#F0F6FF] whitespace-nowrap shrink-0"
        >
          NEON SPRINT
        </a>

        <nav className="flex items-center gap-6 text-sm font-semibold" aria-label="Primary">
          <button
            type="button"
            onClick={goToMenu}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              screen === "MENU" || screen === "PLAYING" || screen === "PAUSED" || screen === "GAME_OVER"
                ? "text-[#00F0FF] border-[#00F0FF]"
                : "text-slate-400 border-transparent hover:text-[#F0F6FF]"
            }`}
          >
            Play
          </button>
          <button
            type="button"
            onClick={() => void openLeaderboard()}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              screen === "LEADERBOARD"
                ? "text-[#00F0FF] border-[#00F0FF]"
                : "text-slate-400 border-transparent hover:text-[#F0F6FF]"
            }`}
          >
            Leaderboard
          </button>
          <button
            type="button"
            onClick={() => setScreen("GUIDE")}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              screen === "GUIDE"
                ? "text-[#00F0FF] border-[#00F0FF]"
                : "text-slate-400 border-transparent hover:text-[#F0F6FF]"
            }`}
          >
            Setup Guide
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={toggleSound}
            aria-label={muted ? "Unmute sound" : "Mute sound"}
            className="inline-flex items-center gap-2 rounded-xl bg-[#132247] border border-sky-400/25 px-4 py-2 text-xs sm:text-sm font-semibold text-[#F0F6FF] hover:border-[#00F0FF] hover:text-[#00F0FF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{muted ? "Sound: Off" : "Sound: On"}</span>
          </button>
        </div>
      </header>

      {/* Main Game Viewport */}
      <main className="flex-1 flex items-center justify-center p-2 sm:p-5 min-h-0">
        <div className="relative w-full max-w-[1240px] h-full max-h-[660px] rounded-2xl overflow-hidden border border-sky-400/20 bg-[#050A18] shadow-2xl">
          <canvas
            ref={canvasRef}
            width={1200}
            height={580}
            onMouseDown={() => {
              if (screen === "PLAYING") engineRef.current?.jump();
            }}
            onTouchStart={(e) => {
              if (screen === "PLAYING") {
                e.preventDefault();
                engineRef.current?.jump();
              }
            }}
            className="block w-full h-full cursor-pointer touch-manipulation"
            aria-label="Neon Sprint Game Canvas"
          />

          {/* Gameplay HUD */}
          {(screen === "PLAYING" || screen === "PAUSED") && (
            <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 sm:px-6 py-3.5 bg-gradient-to-b from-[#060B19]/85 to-transparent pointer-events-none">
              <div className="flex items-baseline gap-3 sm:gap-4 flex-wrap text-sm sm:text-base">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xs font-semibold text-slate-400">Score</span>
                  <span className="font-mono tabular-nums text-lg sm:text-xl font-bold text-[#F0F6FF]">
                    {hud.score}
                  </span>
                </div>
                <span className="text-slate-600" aria-hidden="true">/</span>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xs font-semibold text-slate-400">Coins</span>
                  <span className="font-mono tabular-nums text-lg sm:text-xl font-bold text-[#22FF88]">
                    {hud.coins}
                  </span>
                </div>
                <span className="text-slate-600" aria-hidden="true">/</span>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xs font-semibold text-slate-400">Best</span>
                  <span className="font-mono tabular-nums text-lg sm:text-xl font-bold text-[#00F0FF]">
                    {hud.bestScore}
                  </span>
                </div>
                <span className="hidden sm:inline text-slate-600" aria-hidden="true">/</span>
                <div className="hidden sm:flex items-baseline gap-1.5">
                  <span className="text-xs font-semibold text-slate-400">{hud.difficultyLabel}</span>
                  <span className="font-mono tabular-nums text-base font-bold text-[#FF6B2B]">
                    {hud.speedMultiplier.toFixed(1)}x
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 pointer-events-auto">
                <button
                  type="button"
                  onClick={toggleSound}
                  className="sm:hidden inline-flex items-center justify-center rounded-xl bg-[#132247]/90 border border-sky-400/25 p-2.5 text-slate-200 hover:text-[#00F0FF] cursor-pointer"
                  aria-label="Toggle sound"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={togglePause}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#132247]/90 border border-sky-400/25 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#F0F6FF] hover:border-[#00F0FF] hover:text-[#00F0FF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pause className="w-4 h-4" />
                  Pause
                </button>
              </div>
            </div>
          )}

          {/* SCREEN 1: MAIN MENU */}
          {screen === "MENU" && (
            <section
              aria-labelledby="menuHeading"
              className="absolute inset-0 flex items-center justify-center p-4 bg-[#060B19]/60 backdrop-blur-sm"
            >
              <div className="w-full max-w-lg rounded-2xl bg-[#0A132B]/95 border border-sky-400/20 p-6 sm:p-8 flex flex-col gap-5 shadow-2xl">
                <div className="flex items-center gap-3.5">
                  <svg viewBox="0 0 64 64" fill="none" className="w-11 h-11 shrink-0" aria-hidden="true">
                    <rect width="64" height="64" rx="14" fill="#0D1938" />
                    <rect x="2" y="2" width="60" height="60" rx="12" stroke="#00F0FF" strokeOpacity="0.4" strokeWidth="2" />
                    <path d="M18 46L27 18H36L46 46H38L36 39H27L25 46H18Z" fill="#00F0FF" />
                    <path d="M29 33H34L31.5 24L29 33Z" fill="#0D1938" />
                    <circle cx="48" cy="18" r="5" fill="#22FF88" />
                    <path d="M12 50H52" stroke="#FF6B2B" strokeWidth="3" strokeLinecap="round" />
                  </svg>
                  <h1
                    id="menuHeading"
                    className="font-[var(--font-display)] text-3xl sm:text-4xl font-extrabold tracking-wide text-[#F0F6FF]"
                  >
                    NEON SPRINT
                  </h1>
                </div>

                <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                  Race across the midnight skyline. Leap past plasma hazards and collect neon energy coins as speed intensifies.
                </p>

                <div className="flex items-center gap-2.5 flex-wrap text-sm text-slate-400">
                  <span>
                    Best Score:{" "}
                    <strong className="font-mono tabular-nums text-[#22FF88]">{hud.bestScore}</strong>
                  </span>
                  <span aria-hidden="true">&middot;</span>
                  <span>
                    {backendOnline === null
                      ? "Checking leaderboard..."
                      : backendOnline
                      ? "Leaderboard: Online"
                      : "Leaderboard: Offline Mode"}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <label htmlFor="runnerNameInput" className="text-sm font-semibold text-[#F0F6FF] whitespace-nowrap">
                    Runner Name
                  </label>
                  <input
                    id="runnerNameInput"
                    ref={nameInputRef}
                    type="text"
                    maxLength={18}
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="Runner"
                    className="flex-1 rounded-xl bg-[#060B19] border border-sky-400/20 px-3.5 py-2 text-sm text-[#F0F6FF] focus:outline-none focus:border-[#00F0FF]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-sky-400/15 text-xs text-slate-400">
                  <div>
                    <div className="font-mono font-bold text-[#00F0FF]">Space / Up</div>
                    <div>Jump &amp; Double Jump</div>
                  </div>
                  <div>
                    <div className="font-mono font-bold text-[#00F0FF]">Click / Tap</div>
                    <div>Mouse &amp; Mobile Jump</div>
                  </div>
                  <div>
                    <div className="font-mono font-bold text-[#00F0FF]">P / Esc</div>
                    <div>Pause or Resume</div>
                  </div>
                </div>

                <div className="flex items-center gap-3 flex-wrap pt-1">
                  <button
                    type="button"
                    onClick={startGame}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#00F0FF] px-6 py-3 text-sm font-bold text-[#041022] hover:brightness-110 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Play Game
                  </button>
                  <button
                    type="button"
                    onClick={() => void openLeaderboard()}
                    className="rounded-xl bg-[#132247] border border-sky-400/25 px-5 py-3 text-sm font-semibold text-[#F0F6FF] hover:border-[#00F0FF] hover:text-[#00F0FF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Leaderboard
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* PAUSE OVERLAY */}
          {screen === "PAUSED" && (
            <section
              aria-labelledby="pauseHeading"
              className="absolute inset-0 flex items-center justify-center p-4 bg-[#060B19]/65 backdrop-blur-sm"
            >
              <div className="w-full max-w-md rounded-2xl bg-[#0A132B]/95 border border-sky-400/20 p-6 sm:p-8 flex flex-col gap-5 shadow-2xl">
                <h2 id="pauseHeading" className="font-[var(--font-display)] text-2xl font-bold text-[#F0F6FF]">
                  Game Paused
                </h2>
                <p className="text-sm text-slate-300">
                  Press Space, P, or click Resume to continue your run.
                </p>
                <div className="flex items-center gap-3 flex-wrap">
                  <button
                    type="button"
                    onClick={togglePause}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#00F0FF] px-5 py-2.5 text-sm font-bold text-[#041022] hover:brightness-110 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={startGame}
                    className="rounded-xl bg-[#132247] border border-sky-400/25 px-4 py-2.5 text-sm font-semibold text-[#F0F6FF] hover:border-[#00F0FF] cursor-pointer"
                  >
                    Restart
                  </button>
                  <button
                    type="button"
                    onClick={goToMenu}
                    className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-400 hover:text-white cursor-pointer"
                  >
                    Main Menu
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* SCREEN 3: GAME OVER */}
          {screen === "GAME_OVER" && summary && (
            <section
              aria-labelledby="gameOverHeading"
              className="absolute inset-0 flex items-center justify-center p-4 bg-[#060B19]/65 backdrop-blur-sm"
            >
              <div className="w-full max-w-md rounded-2xl bg-[#0A132B]/95 border border-sky-400/20 p-6 sm:p-8 flex flex-col gap-5 shadow-2xl">
                <div>
                  <h2 id="gameOverHeading" className="font-[var(--font-display)] text-2xl font-bold text-[#F0F6FF]">
                    Run Complete
                  </h2>
                  {summary.isNewBest && (
                    <p className="text-sm font-semibold text-[#22FF88] mt-1">
                      New Personal Best Achieved
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4 py-4 border-y border-sky-400/15">
                  <div>
                    <div className="text-xs text-slate-400">Final Score</div>
                    <div className="font-mono tabular-nums text-2xl font-bold text-[#00F0FF]">
                      {summary.finalScore}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Best Score</div>
                    <div className="font-mono tabular-nums text-2xl font-bold text-[#22FF88]">
                      {summary.bestScore}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Coins Collected</div>
                    <div className="font-mono tabular-nums text-xl font-bold text-[#F0F6FF]">
                      {summary.coins}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Peak Speed</div>
                    <div className="font-mono tabular-nums text-xl font-bold text-[#FF6B2B]">
                      {summary.peakMultiplier.toFixed(1)}x
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-400">{saveStatus}</p>

                <div className="flex items-center gap-3 flex-wrap">
                  <button
                    type="button"
                    onClick={startGame}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#00F0FF] px-5 py-2.5 text-sm font-bold text-[#041022] hover:brightness-110 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Restart
                  </button>
                  <button
                    type="button"
                    onClick={() => void openLeaderboard()}
                    className="rounded-xl bg-[#132247] border border-sky-400/25 px-4 py-2.5 text-sm font-semibold text-[#F0F6FF] hover:border-[#00F0FF] cursor-pointer"
                  >
                    Leaderboard
                  </button>
                  <button
                    type="button"
                    onClick={goToMenu}
                    className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-400 hover:text-white cursor-pointer"
                  >
                    Main Menu
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* SCREEN 4: LEADERBOARD */}
          {screen === "LEADERBOARD" && (
            <section className="absolute inset-0 flex items-center justify-center p-4 bg-[#060B19]/70 backdrop-blur-sm">
              <LeaderboardPanel
                scores={leaderboard}
                loading={leaderboardLoading}
                isOffline={backendOnline === false}
                latestId={latestScoreId}
                onRefresh={() => void openLeaderboard()}
                onPlay={startGame}
                onBackToMenu={goToMenu}
              />
            </section>
          )}

          {/* BEGINNER SETUP GUIDE */}
          {screen === "GUIDE" && (
            <section className="absolute inset-0 flex items-center justify-center p-4 bg-[#060B19]/70 backdrop-blur-sm">
              <BeginnerGuidePanel onClose={goToMenu} />
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
