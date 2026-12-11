/**
 * ============================================================================
 * NEON SPRINT - 2D Endless Runner Game Engine (Vanilla HTML5 Canvas + JS)
 * ============================================================================
 * Architecture Overview for Beginners:
 * 1. Configuration & State: Stores screen state, physics constants, and player data.
 * 2. Web Audio SoundFX: Generates arcade sound effects using the browser's AudioContext.
 * 3. Parallax City Renderer: Draws stars, drifting clouds, futuristic towers, and track.
 * 4. Player Physics & Animation: Handles gravity, jumping, double-jumping, and running poses.
 * 5. Obstacles, Coins & Particles: Spawns varied hazards, rotating coins, and burst effects.
 * 6. Game Loop (requestAnimationFrame): Updates delta-time physics and renders 60fps frames.
 * 7. FastAPI Backend Integration: Sends/fetches scores via fetch() with localStorage fallback.
 */

(function () {
  "use strict";

  // --------------------------------------------------------------------------
  // 1. API CONFIGURATION
  // --------------------------------------------------------------------------
  // When running locally with VS Code Live Server (e.g. port 5500) and FastAPI (port 8000),
  // we point API requests to http://127.0.0.1:8000. If served from the same origin, use "".
  const API_BASE_URL =
    window.location.port === "8000" || window.location.port === "3000"
      ? ""
      : "http://127.0.0.1:8000";

  const STORAGE_KEYS = {
    BEST_SCORE: "neon_sprint_best_score",
    PLAYER_NAME: "neon_sprint_player_name",
    LOCAL_SCORES: "neon_sprint_local_scores",
    MUTED: "neon_sprint_muted",
  };

  // --------------------------------------------------------------------------
  // 2. DOM ELEMENT REFERENCES
  // --------------------------------------------------------------------------
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const hudOverlay = document.getElementById("hudOverlay");
  const hudScore = document.getElementById("hudScore");
  const hudCoins = document.getElementById("hudCoins");
  const hudBest = document.getElementById("hudBest");
  const hudSpeed = document.getElementById("hudSpeed");

  const menuScreen = document.getElementById("menuScreen");
  const pauseScreen = document.getElementById("pauseScreen");
  const gameOverScreen = document.getElementById("gameOverScreen");
  const leaderboardScreen = document.getElementById("leaderboardScreen");

  const menuBestScore = document.getElementById("menuBestScore");
  const backendStatusText = document.getElementById("backendStatusText");
  const playerNameInput = document.getElementById("playerNameInput");

  const finalScoreEl = document.getElementById("finalScore");
  const finalBestScoreEl = document.getElementById("finalBestScore");
  const finalCoinsEl = document.getElementById("finalCoins");
  const finalSpeedEl = document.getElementById("finalSpeed");
  const newRecordBanner = document.getElementById("newRecordBanner");
  const saveStatusText = document.getElementById("saveStatusText");
  const leaderboardBody = document.getElementById("leaderboardBody");
  const leaderboardSubtitle = document.getElementById("leaderboardSubtitle");

  const navMenuBtn = document.getElementById("navMenuBtn");
  const navLeaderboardBtn = document.getElementById("navLeaderboardBtn");
  const soundToggleBtn = document.getElementById("soundToggleBtn");

  // --------------------------------------------------------------------------
  // 3. WEB AUDIO API SOUND SYNTHESIZER (NO PAID AUDIO FILES REQUIRED)
  // --------------------------------------------------------------------------
  const SoundFX = {
    ctx: null,
    muted: localStorage.getItem(STORAGE_KEYS.MUTED) === "true",

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    },

    playTone(startFreq, endFreq, duration, type = "sine", volume = 0.14) {
      if (this.muted) return;
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(endFreq, 20), now + duration);

      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + duration);
    },

    jump(isDouble = false) {
      if (isDouble) {
        this.playTone(360, 740, 0.16, "triangle", 0.16);
      } else {
        this.playTone(220, 520, 0.14, "triangle", 0.15);
      }
    },

    coin() {
      this.playTone(760, 1180, 0.09, "sine", 0.12);
      setTimeout(() => this.playTone(1180, 1480, 0.1, "sine", 0.1), 55);
    },

    crash() {
      this.playTone(180, 48, 0.35, "sawtooth", 0.22);
    },

    milestone() {
      this.playTone(523, 659, 0.1, "triangle", 0.1);
      setTimeout(() => this.playTone(659, 784, 0.14, "triangle", 0.12), 80);
    },
  };

  function updateSoundButton() {
    soundToggleBtn.textContent = SoundFX.muted ? "Sound: Off" : "Sound: On";
  }

  // --------------------------------------------------------------------------
  // 4. GAME WORLD CONSTANTS & STATE
  // --------------------------------------------------------------------------
  const WORLD = {
    WIDTH: 1200,
    HEIGHT: 580,
    GROUND_Y: 475,
    GRAVITY: 2250,
    JUMP_VELOCITY: -820,
    DOUBLE_JUMP_VELOCITY: -730,
    BASE_SPEED: 390,
    MAX_SPEED: 940,
    SPEED_ACCEL: 9.5, // Speed increase per second
  };

  const state = {
    screen: "MENU", // MENU | PLAYING | PAUSED | GAME_OVER | LEADERBOARD
    score: 0,
    distanceScore: 0,
    coinBonus: 0,
    coins: 0,
    bestScore: parseInt(localStorage.getItem(STORAGE_KEYS.BEST_SCORE) || "0", 10) || 0,
    speed: WORLD.BASE_SPEED,
    peakMultiplier: 1.0,
    time: 0,
    lastFrameTime: 0,
    nextMilestone: 500,
    backendOnline: false,
    latestSubmissionId: null,
  };

  const player = {
    x: 155,
    y: WORLD.GROUND_Y - 68,
    width: 44,
    height: 68,
    vy: 0,
    onGround: true,
    jumpsRemaining: 2,
    runCycle: 0,
    squashY: 1,
    trail: [],
  };

  let obstacles = [];
  let coins = [];
  let particles = [];
  let floatingTexts = [];
  let obstacleTimer = 0;

  // Background parallax entities
  const stars = Array.from({ length: 55 }, () => ({
    x: Math.random() * WORLD.WIDTH,
    y: Math.random() * (WORLD.GROUND_Y - 120),
    radius: 0.8 + Math.random() * 1.8,
    twinkleOffset: Math.random() * Math.PI * 2,
  }));

  const clouds = Array.from({ length: 7 }, (_, i) => ({
    x: (i * 210) % WORLD.WIDTH,
    y: 55 + Math.random() * 150,
    width: 140 + Math.random() * 130,
    height: 26 + Math.random() * 20,
    speedFactor: 0.08 + Math.random() * 0.07,
  }));

  const farBuildings = generateSkyline(16, 110, 230, 75, 115);
  const nearBuildings = generateSkyline(13, 85, 195, 95, 145);

  function generateSkyline(count, minH, maxH, minW, maxW) {
    const items = [];
    let cursorX = 0;
    for (let i = 0; i < count; i++) {
      const width = minW + Math.random() * (maxW - minW);
      const height = minH + Math.random() * (maxH - minH);
      const accentColor = i % 3 === 0 ? "#00f0ff" : i % 3 === 1 ? "#22ff88" : "#ff6b2b";
      items.push({
        x: cursorX,
        width,
        height,
        accentColor,
        windows: Math.floor(width / 22),
      });
      cursorX += width + 18;
    }
    return items;
  }

  // --------------------------------------------------------------------------
  // 5. SCREEN MANAGEMENT & UI HELPERS
  // --------------------------------------------------------------------------
  function showScreen(screenName) {
    state.screen = screenName;

    menuScreen.classList.toggle("hidden", screenName !== "MENU");
    pauseScreen.classList.toggle("hidden", screenName !== "PAUSED");
    gameOverScreen.classList.toggle("hidden", screenName !== "GAME_OVER");
    leaderboardScreen.classList.toggle("hidden", screenName !== "LEADERBOARD");
    hudOverlay.classList.toggle(
      "hidden",
      screenName !== "PLAYING" && screenName !== "PAUSED"
    );

    navMenuBtn.classList.toggle("active", screenName === "MENU");
    navLeaderboardBtn.classList.toggle("active", screenName === "LEADERBOARD");
  }

  function updateHUD() {
    hudScore.textContent = String(Math.floor(state.score));
    hudCoins.textContent = String(state.coins);
    hudBest.textContent = String(state.bestScore);
    const mult = (state.speed / WORLD.BASE_SPEED).toFixed(1);
    hudSpeed.textContent = `${mult}x`;
    menuBestScore.textContent = String(state.bestScore);
  }

  // --------------------------------------------------------------------------
  // 6. GAMEPLAY ACTIONS: START, JUMP, PAUSE, GAME OVER
  // --------------------------------------------------------------------------
  function resetRun() {
    state.score = 0;
    state.distanceScore = 0;
    state.coinBonus = 0;
    state.coins = 0;
    state.speed = WORLD.BASE_SPEED;
    state.peakMultiplier = 1.0;
    state.nextMilestone = 500;
    state.latestSubmissionId = null;

    player.y = WORLD.GROUND_Y - player.height;
    player.vy = 0;
    player.onGround = true;
    player.jumpsRemaining = 2;
    player.runCycle = 0;
    player.squashY = 1;
    player.trail = [];

    obstacles = [];
    coins = [];
    particles = [];
    floatingTexts = [];
    obstacleTimer = 0.85;

    updateHUD();
  }

  function startGame() {
    const cleanName = (playerNameInput.value || "").trim().slice(0, 18) || "Runner";
    localStorage.setItem(STORAGE_KEYS.PLAYER_NAME, cleanName);
    SoundFX.init();
    resetRun();
    showScreen("PLAYING");
  }

  function togglePause() {
    if (state.screen === "PLAYING") {
      showScreen("PAUSED");
    } else if (state.screen === "PAUSED") {
      state.lastFrameTime = performance.now();
      showScreen("PLAYING");
    }
  }

  function performJump() {
    if (state.screen !== "PLAYING") return;

    if (player.onGround) {
      player.vy = WORLD.JUMP_VELOCITY;
      player.onGround = false;
      player.jumpsRemaining = 1;
      player.squashY = 1.18;
      SoundFX.jump(false);
      spawnBurst(player.x + player.width / 2, WORLD.GROUND_Y, "#00f0ff", 10);
    } else if (player.jumpsRemaining > 0) {
      player.vy = WORLD.DOUBLE_JUMP_VELOCITY;
      player.jumpsRemaining = 0;
      player.squashY = 1.15;
      SoundFX.jump(true);
      spawnBurst(player.x + player.width / 2, player.y + player.height, "#22ff88", 12);
    }
  }

  function triggerGameOver() {
    SoundFX.crash();
    spawnBurst(player.x + player.width / 2, player.y + player.height / 2, "#ff6b2b", 26);

    const finalScore = Math.floor(state.score);
    const isNewBest = finalScore > state.bestScore;
    if (isNewBest) {
      state.bestScore = finalScore;
      localStorage.setItem(STORAGE_KEYS.BEST_SCORE, String(finalScore));
    }

    finalScoreEl.textContent = String(finalScore);
    finalBestScoreEl.textContent = String(state.bestScore);
    finalCoinsEl.textContent = String(state.coins);
    finalSpeedEl.textContent = `${state.peakMultiplier.toFixed(1)}x`;
    newRecordBanner.classList.toggle("hidden", !isNewBest);

    showScreen("GAME_OVER");
    updateHUD();
    submitScoreToBackend(finalScore, state.coins);
  }

  // --------------------------------------------------------------------------
  // 7. PROCEDURAL OBSTACLES, COINS & PARTICLES
  // --------------------------------------------------------------------------
  function spawnObstaclePattern() {
    const roll = Math.random();
    const spawnX = WORLD.WIDTH + 60;

    if (roll < 0.32) {
      // Type 1: Tall Neon Laser Pylon
      obstacles.push({
        type: "laser_pylon",
        x: spawnX,
        y: WORLD.GROUND_Y - 76,
        width: 34,
        height: 76,
      });
      spawnCoinArc(spawnX + 17, WORLD.GROUND_Y - 145, 3);
    } else if (roll < 0.6) {
      // Type 2: Armored Cyber Barrier (Wider)
      obstacles.push({
        type: "cyber_crate",
        x: spawnX,
        y: WORLD.GROUND_Y - 52,
        width: 66,
        height: 52,
      });
      spawnCoinLine(spawnX + 100, WORLD.GROUND_Y - 40, 3);
    } else if (roll < 0.84) {
      // Type 3: Low Hover Patrol Drone (Bobbing vertical motion)
      obstacles.push({
        type: "hover_drone",
        x: spawnX,
        y: WORLD.GROUND_Y - 92,
        baseY: WORLD.GROUND_Y - 92,
        width: 56,
        height: 36,
        phase: Math.random() * Math.PI * 2,
      });
      spawnCoinArc(spawnX + 28, WORLD.GROUND_Y - 160, 3);
    } else {
      // Type 4: Twin Plasma Spikes
      obstacles.push({
        type: "plasma_gate",
        x: spawnX,
        y: WORLD.GROUND_Y - 64,
        width: 54,
        height: 64,
      });
      spawnCoinArc(spawnX + 27, WORLD.GROUND_Y - 140, 4);
    }
  }

  function spawnCoinArc(centerX, peakY, count) {
    const spacing = 42;
    const startX = centerX - ((count - 1) * spacing) / 2;
    for (let i = 0; i < count; i++) {
      const norm = count > 1 ? (i / (count - 1)) * 2 - 1 : 0;
      const offsetY = norm * norm * 28;
      coins.push({
        x: startX + i * spacing,
        y: peakY + offsetY,
        radius: 13,
        spin: i * 0.6,
        collected: false,
      });
    }
  }

  function spawnCoinLine(startX, y, count) {
    for (let i = 0; i < count; i++) {
      coins.push({
        x: startX + i * 42,
        y,
        radius: 13,
        spin: i * 0.5,
        collected: false,
      });
    }
  }

  function spawnBurst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 70 + Math.random() * 240;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        size: 2.5 + Math.random() * 3.5,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        color,
      });
    }
  }

  // --------------------------------------------------------------------------
  // 8. PHYSICS & COLLISION DETECTION (AABB WITH FORGIVING HITBOX)
  // --------------------------------------------------------------------------
  function updateGameplay(dt) {
    // Increase game speed gradually over time
    state.speed = Math.min(WORLD.MAX_SPEED, state.speed + WORLD.SPEED_ACCEL * dt);
    const currentMult = state.speed / WORLD.BASE_SPEED;
    state.peakMultiplier = Math.max(state.peakMultiplier, currentMult);

    // Distance-based score progression
    state.distanceScore += dt * 28 * currentMult;
    state.score = state.distanceScore + state.coinBonus;

    if (state.score >= state.nextMilestone) {
      SoundFX.milestone();
      floatingTexts.push({
        x: player.x + 20,
        y: player.y - 22,
        text: `${state.nextMilestone} PTS`,
        color: "#00f0ff",
        life: 1.0,
      });
      state.nextMilestone += 500;
    }

    // Player jumping & gravity physics
    player.vy += WORLD.GRAVITY * dt;
    player.y += player.vy * dt;

    if (player.y >= WORLD.GROUND_Y - player.height) {
      if (!player.onGround) {
        player.squashY = 0.84; // Subtle landing squash
      }
      player.y = WORLD.GROUND_Y - player.height;
      player.vy = 0;
      player.onGround = true;
      player.jumpsRemaining = 2;
    }

    // Smoothly return squash/stretch to 1.0
    player.squashY += (1 - player.squashY) * Math.min(1, dt * 14);
    player.runCycle += dt * (state.speed * 0.032);

    // Neon motion trail behind runner
    player.trail.unshift({ x: player.x + 10, y: player.y + player.height * 0.45 });
    if (player.trail.length > 8) player.trail.pop();
    for (let i = 0; i < player.trail.length; i++) {
      player.trail[i].x -= state.speed * dt * 0.5;
    }

    // Spawn new obstacles at fair, speed-adjusted intervals
    obstacleTimer -= dt;
    if (obstacleTimer <= 0) {
      spawnObstaclePattern();
      const minGapTime = Math.max(0.68, 1.35 - (currentMult - 1) * 0.32);
      const maxGapTime = Math.max(1.05, 1.95 - (currentMult - 1) * 0.35);
      obstacleTimer = minGapTime + Math.random() * (maxGapTime - minGapTime);
    }

    // Forgiving player hitbox (slightly inset from visual outline)
    const hitbox = {
      x: player.x + 8,
      y: player.y + 6,
      width: player.width - 16,
      height: player.height - 10,
    };

    // Update obstacles & check collisions
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const obs = obstacles[i];
      obs.x -= state.speed * dt;
      if (obs.type === "hover_drone") {
        obs.y = obs.baseY + Math.sin(state.time * 4.5 + obs.phase) * 10;
      }

      if (
        hitbox.x < obs.x + obs.width - 4 &&
        hitbox.x + hitbox.width > obs.x + 4 &&
        hitbox.y < obs.y + obs.height - 4 &&
        hitbox.y + hitbox.height > obs.y + 4
      ) {
        triggerGameOver();
        return;
      }

      if (obs.x + obs.width < -60) {
        obstacles.splice(i, 1);
      }
    }

    // Update coins & check collection
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.x -= state.speed * dt;
      c.spin += dt * 6;

      const dx = player.x + player.width / 2 - c.x;
      const dy = player.y + player.height / 2 - c.y;
      if (!c.collected && dx * dx + dy * dy < (c.radius + 24) * (c.radius + 24)) {
        c.collected = true;
        state.coins += 1;
        state.coinBonus += 25;
        SoundFX.coin();
        spawnBurst(c.x, c.y, "#22ff88", 12);
        floatingTexts.push({
          x: c.x,
          y: c.y - 12,
          text: "+25",
          color: "#22ff88",
          life: 0.75,
        });
      }

      if (c.collected || c.x < -50) {
        coins.splice(i, 1);
      }
    }

    updateParticles(dt);
    updateHUD();
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 42 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }
  }

  function updateAmbientBackground(dt) {
    // Keep skyline moving smoothly on menu & game over screens
    const ambientSpeed = state.screen === "PLAYING" ? state.speed : 120;
    scrollSkyline(farBuildings, ambientSpeed * 0.16 * dt);
    scrollSkyline(nearBuildings, ambientSpeed * 0.36 * dt);

    for (const cloud of clouds) {
      cloud.x -= ambientSpeed * cloud.speedFactor * dt;
      if (cloud.x + cloud.width < -20) {
        cloud.x = WORLD.WIDTH + 30;
      }
    }
  }

  function scrollSkyline(buildings, deltaX) {
    let maxRight = 0;
    for (const b of buildings) {
      b.x -= deltaX;
      maxRight = Math.max(maxRight, b.x + b.width);
    }
    for (const b of buildings) {
      if (b.x + b.width < -20) {
        b.x = maxRight + 18;
        maxRight = b.x + b.width;
      }
    }
  }

  // --------------------------------------------------------------------------
  // 9. CANVAS RENDERING (FUTURISTIC CITYSCAPE, RUNNER, OBSTACLES, COINS)
  // --------------------------------------------------------------------------
  function render() {
    // Sky gradient (Deep dark blue night sky)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, WORLD.HEIGHT);
    skyGrad.addColorStop(0, "#040814");
    skyGrad.addColorStop(0.55, "#091533");
    skyGrad.addColorStop(1, "#0f224d");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, WORLD.WIDTH, WORLD.HEIGHT);

    // Distant twilight glow horizon
    const horizonGlow = ctx.createRadialGradient(
      WORLD.WIDTH * 0.65,
      WORLD.GROUND_Y - 40,
      40,
      WORLD.WIDTH * 0.65,
      WORLD.GROUND_Y - 40,
      540
    );
    horizonGlow.addColorStop(0, "rgba(0, 240, 255, 0.14)");
    horizonGlow.addColorStop(0.6, "rgba(34, 255, 136, 0.04)");
    horizonGlow.addColorStop(1, "rgba(6, 11, 25, 0)");
    ctx.fillStyle = horizonGlow;
    ctx.fillRect(0, 0, WORLD.WIDTH, WORLD.GROUND_Y);

    // Stars
    for (const star of stars) {
      const alpha = 0.35 + 0.45 * Math.sin(state.time * 2 + star.twinkleOffset);
      ctx.fillStyle = `rgba(210, 235, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Moving atmospheric neon mist clouds
    for (const cloud of clouds) {
      ctx.fillStyle = "rgba(36, 75, 145, 0.22)";
      ctx.beginPath();
      ctx.roundRect(cloud.x, cloud.y, cloud.width, cloud.height, cloud.height / 2);
      ctx.fill();
    }

    // Far & near parallax city silhouettes
    drawSkyline(farBuildings, "#0b1736", 0.35);
    drawSkyline(nearBuildings, "#102048", 0.75);

    // Neon highway track & perspective speed grid
    drawTrack();

    // Draw collectibles, obstacles, player, and particles
    drawCoins();
    drawObstacles();
    drawPlayer();
    drawParticles();
  }

  function drawSkyline(buildings, bodyColor, windowAlpha) {
    for (const b of buildings) {
      const topY = WORLD.GROUND_Y - b.height;
      ctx.fillStyle = bodyColor;
      ctx.fillRect(b.x, topY, b.width, b.height);

      // Neon rooftop trim
      ctx.fillStyle = b.accentColor;
      ctx.globalAlpha = windowAlpha * 0.65;
      ctx.fillRect(b.x, topY, b.width, 3);

      // Lit window grid
      ctx.fillStyle = "#5eead4";
      ctx.globalAlpha = windowAlpha * 0.24;
      const rows = Math.floor((b.height - 20) / 22);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < b.windows; c++) {
          if ((r + c) % 3 !== 0) {
            ctx.fillRect(b.x + 10 + c * 20, topY + 14 + r * 22, 9, 11);
          }
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawTrack() {
    ctx.fillStyle = "#060c1d";
    ctx.fillRect(0, WORLD.GROUND_Y, WORLD.WIDTH, WORLD.HEIGHT - WORLD.GROUND_Y);

    // Glowing cyan ground rail
    ctx.save();
    ctx.shadowColor = "#00f0ff";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "#00f0ff";
    ctx.fillRect(0, WORLD.GROUND_Y, WORLD.WIDTH, 3);
    ctx.restore();

    // Moving floor grid lines
    const gridSpacing = 80;
    const offset = (state.time * (state.screen === "PLAYING" ? state.speed : 120)) % gridSpacing;
    ctx.strokeStyle = "rgba(0, 240, 255, 0.16)";
    ctx.lineWidth = 1.5;
    for (let x = -offset; x < WORLD.WIDTH + gridSpacing; x += gridSpacing) {
      ctx.beginPath();
      ctx.moveTo(x, WORLD.GROUND_Y + 3);
      ctx.lineTo(x - 45, WORLD.HEIGHT);
      ctx.stroke();
    }
  }

  function drawPlayer() {
    // Energy trail
    for (let i = 0; i < player.trail.length; i++) {
      const t = player.trail[i];
      const alpha = (1 - i / player.trail.length) * 0.28;
      ctx.fillStyle = `rgba(0, 240, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 12 - i * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    const centerX = player.x + player.width / 2;
    const bottomY = player.y + player.height;
    ctx.translate(centerX, bottomY);
    ctx.scale(1 / Math.sqrt(player.squashY), player.squashY);

    const legSwing = player.onGround ? Math.sin(player.runCycle) * 13 : 8;
    const armSwing = player.onGround ? -Math.sin(player.runCycle) * 11 : -10;

    // Back leg
    ctx.strokeStyle = "#0ea5e9";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-4, -24);
    ctx.lineTo(-4 - legSwing, -4);
    ctx.stroke();

    // Front leg
    ctx.strokeStyle = "#00f0ff";
    ctx.beginPath();
    ctx.moveTo(4, -24);
    ctx.lineTo(4 + legSwing, -4);
    ctx.stroke();

    // Runner torso jacket
    ctx.fillStyle = "#10234d";
    ctx.strokeStyle = "#00f0ff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-14, -48, 28, 28, 7);
    ctx.fill();
    ctx.stroke();

    // Neon chest core stripe
    ctx.fillStyle = "#22ff88";
    ctx.fillRect(-3, -42, 9, 14);

    // Front arm
    ctx.strokeStyle = "#22ff88";
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(4, -42);
    ctx.lineTo(12 + armSwing * 0.6, -26);
    ctx.stroke();

    // Futuristic helmet & glowing cyan visor
    ctx.fillStyle = "#0b193b";
    ctx.strokeStyle = "#00f0ff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(2, -57, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#00f0ff";
    ctx.beginPath();
    ctx.roundRect(2, -62, 13, 7, 3);
    ctx.fill();

    ctx.restore();
  }

  function drawObstacles() {
    for (const obs of obstacles) {
      ctx.save();
      ctx.shadowColor = "#ff6b2b";
      ctx.shadowBlur = 12;

      if (obs.type === "laser_pylon") {
        ctx.fillStyle = "#2b1215";
        ctx.strokeStyle = "#ff6b2b";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(obs.x, obs.y, obs.width, obs.height, 6);
        ctx.fill();
        ctx.stroke();

        // Inner plasma beam
        ctx.fillStyle = "#ff9a52";
        ctx.fillRect(obs.x + obs.width / 2 - 4, obs.y + 8, 8, obs.height - 16);
      } else if (obs.type === "cyber_crate") {
        ctx.fillStyle = "#1d1424";
        ctx.strokeStyle = "#ff6b2b";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(obs.x, obs.y, obs.width, obs.height, 6);
        ctx.fill();
        ctx.stroke();

        // Hazard diagonal stripe
        ctx.strokeStyle = "#ff9a52";
        ctx.beginPath();
        ctx.moveTo(obs.x + 12, obs.y + obs.height - 10);
        ctx.lineTo(obs.x + obs.width - 12, obs.y + 10);
        ctx.stroke();
      } else if (obs.type === "hover_drone") {
        ctx.fillStyle = "#261322";
        ctx.strokeStyle = "#ff6b2b";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(obs.x, obs.y, obs.width, obs.height, 14);
        ctx.fill();
        ctx.stroke();

        // Drone eye
        ctx.fillStyle = "#ffae42";
        ctx.beginPath();
        ctx.arc(obs.x + 16, obs.y + obs.height / 2, 6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Plasma Gate Spikes
        ctx.fillStyle = "#ff6b2b";
        ctx.beginPath();
        ctx.moveTo(obs.x, obs.y + obs.height);
        ctx.lineTo(obs.x + obs.width * 0.25, obs.y);
        ctx.lineTo(obs.x + obs.width * 0.5, obs.y + obs.height);
        ctx.lineTo(obs.x + obs.width * 0.75, obs.y);
        ctx.lineTo(obs.x + obs.width, obs.y + obs.height);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }

  function drawCoins() {
    for (const c of coins) {
      const scaleX = Math.max(0.28, Math.abs(Math.cos(c.spin)));
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(scaleX, 1);

      ctx.shadowColor = "#22ff88";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "#22ff88";
      ctx.beginPath();
      ctx.arc(0, 0, c.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#062e1e";
      ctx.beginPath();
      ctx.arc(0, 0, c.radius * 0.52, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    ctx.font = "700 15px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    for (const ft of floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;
  }

  // --------------------------------------------------------------------------
  // 10. MAIN GAME LOOP (60 FPS DELTA-TIME LOOP)
  // --------------------------------------------------------------------------
  function gameLoop(timestamp) {
    if (!state.lastFrameTime) state.lastFrameTime = timestamp;
    const rawDt = (timestamp - state.lastFrameTime) / 1000;
    state.lastFrameTime = timestamp;
    const dt = Math.min(rawDt, 0.05); // Prevent huge physics jumps if tab was inactive

    state.time += dt;

    if (state.screen !== "PAUSED") {
      updateAmbientBackground(dt);
    }
    if (state.screen === "PLAYING") {
      updateGameplay(dt);
    } else if (state.screen === "GAME_OVER") {
      updateParticles(dt);
    }

    render();
    requestAnimationFrame(gameLoop);
  }

  // --------------------------------------------------------------------------
  // 11. PYTHON FASTAPI BACKEND COMMUNICATION (WITH OFFLINE FALLBACK)
  // --------------------------------------------------------------------------
  async function checkBackendHealth() {
    try {
      const res = await fetch(`${API_BASE_URL}/api/health`);
      if (!res.ok) throw new Error("Health check failed");
      state.backendOnline = true;
      backendStatusText.textContent = "Leaderboard: Online";
      await fetchBestScoreFromBackend();
    } catch {
      state.backendOnline = false;
      backendStatusText.textContent = "Leaderboard: Offline Mode (Local Saves)";
    }
  }

  async function fetchBestScoreFromBackend() {
    try {
      const res = await fetch(`${API_BASE_URL}/api/scores/best`);
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data.best_score === "number" && data.best_score > state.bestScore) {
        state.bestScore = data.best_score;
        localStorage.setItem(STORAGE_KEYS.BEST_SCORE, String(state.bestScore));
        updateHUD();
      }
    } catch {
      // Silently stay with local best score
    }
  }

  function saveScoreLocally(entry) {
    const existing = JSON.parse(localStorage.getItem(STORAGE_KEYS.LOCAL_SCORES) || "[]");
    existing.push(entry);
    existing.sort((a, b) => b.score - a.score);
    localStorage.setItem(STORAGE_KEYS.LOCAL_SCORES, JSON.stringify(existing.slice(0, 20)));
  }

  async function submitScoreToBackend(score, coinsCollected) {
    const playerName = (playerNameInput.value || "").trim().slice(0, 18) || "Runner";
    const localEntry = {
      id: `local-${Date.now()}`,
      player_name: playerName,
      score,
      coins: coinsCollected,
      created_at: new Date().toISOString(),
    };
    saveScoreLocally(localEntry);

    saveStatusText.textContent = "Saving score to leaderboard...";
    try {
      const res = await fetch(`${API_BASE_URL}/api/scores`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          player_name: playerName,
          score,
          coins: coinsCollected,
        }),
      });
      if (!res.ok) throw new Error("Failed to save score");
      const saved = await res.json();
      state.backendOnline = true;
      state.latestSubmissionId = saved.id || null;
      saveStatusText.textContent = saved.rank
        ? `Saved to leaderboard (Rank #${saved.rank})`
        : "Score saved to leaderboard.";
    } catch {
      state.backendOnline = false;
      saveStatusText.textContent = "Backend offline — score saved locally in browser.";
    }
  }

  async function loadLeaderboard() {
    showScreen("LEADERBOARD");
    leaderboardBody.innerHTML = '<tr><td colspan="5" class="empty-cell">Loading scores...</td></tr>';

    try {
      const res = await fetch(`${API_BASE_URL}/api/scores`);
      if (!res.ok) throw new Error("Failed to load");
      const data = await res.json();
      const rows = Array.isArray(data.scores) ? data.scores : [];
      state.backendOnline = true;
      leaderboardSubtitle.textContent = "Top 20 runs synced from the FastAPI backend.";
      renderLeaderboardRows(rows);
    } catch {
      state.backendOnline = false;
      leaderboardSubtitle.textContent = "Backend offline — showing local browser scores.";
      const localRows = JSON.parse(localStorage.getItem(STORAGE_KEYS.LOCAL_SCORES) || "[]");
      renderLeaderboardRows(localRows);
    }
  }

  function renderLeaderboardRows(rows) {
    if (!rows.length) {
      leaderboardBody.innerHTML =
        '<tr><td colspan="5" class="empty-cell">No runs recorded yet. Play a round to claim #1.</td></tr>';
      return;
    }

    leaderboardBody.innerHTML = "";
    rows.slice(0, 20).forEach((row, index) => {
      const tr = document.createElement("tr");
      if (state.latestSubmissionId && row.id === state.latestSubmissionId) {
        tr.classList.add("highlight-row");
      }

      const rankTd = document.createElement("td");
      rankTd.className = index < 3 ? "rank-top tabular-nums" : "tabular-nums";
      rankTd.textContent = `#${index + 1}`;

      const nameTd = document.createElement("td");
      nameTd.textContent = row.player_name || "Runner";

      const scoreTd = document.createElement("td");
      scoreTd.className = "num tabular-nums";
      scoreTd.textContent = String(row.score);

      const coinsTd = document.createElement("td");
      coinsTd.className = "num tabular-nums";
      coinsTd.textContent = String(row.coins ?? 0);

      const dateTd = document.createElement("td");
      dateTd.className = "num tabular-nums";
      dateTd.textContent = formatShortDate(row.created_at);

      tr.append(rankTd, nameTd, scoreTd, coinsTd, dateTd);
      leaderboardBody.appendChild(tr);
    });
  }

  function formatShortDate(iso) {
    if (!iso) return "-";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "-";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  // --------------------------------------------------------------------------
  // 12. INPUT EVENT LISTENERS (KEYBOARD, MOUSE, MOBILE TOUCH)
  // --------------------------------------------------------------------------
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      if (document.activeElement === playerNameInput) return;
      e.preventDefault();
      if (state.screen === "PLAYING") {
        performJump();
      } else if (state.screen === "PAUSED" && e.code === "Space") {
        togglePause();
      }
    } else if (e.code === "KeyP" || e.code === "Escape") {
      if (state.screen === "PLAYING" || state.screen === "PAUSED") {
        togglePause();
      }
    }
  });

  canvas.addEventListener("mousedown", () => {
    if (state.screen === "PLAYING") {
      performJump();
    }
  });

  canvas.addEventListener(
    "touchstart",
    (e) => {
      if (state.screen === "PLAYING") {
        e.preventDefault();
        performJump();
      }
    },
    { passive: false }
  );

  // UI Button Bindings
  document.getElementById("playBtn").addEventListener("click", startGame);
  document.getElementById("restartBtn").addEventListener("click", startGame);
  document.getElementById("pauseBtn").addEventListener("click", togglePause);
  document.getElementById("resumeBtn").addEventListener("click", togglePause);
  document.getElementById("pauseRestartBtn").addEventListener("click", startGame);
  document.getElementById("pauseMenuBtn").addEventListener("click", () => showScreen("MENU"));
  document.getElementById("mainMenuBtn").addEventListener("click", () => showScreen("MENU"));

  document.getElementById("menuLeaderboardBtn").addEventListener("click", loadLeaderboard);
  document.getElementById("gameOverLeaderboardBtn").addEventListener("click", loadLeaderboard);
  document.getElementById("refreshLeaderboardBtn").addEventListener("click", loadLeaderboard);
  document.getElementById("leaderboardPlayBtn").addEventListener("click", startGame);
  document.getElementById("leaderboardBackBtn").addEventListener("click", () => showScreen("MENU"));

  navMenuBtn.addEventListener("click", () => showScreen("MENU"));
  navLeaderboardBtn.addEventListener("click", loadLeaderboard);

  soundToggleBtn.addEventListener("click", () => {
    SoundFX.muted = !SoundFX.muted;
    localStorage.setItem(STORAGE_KEYS.MUTED, String(SoundFX.muted));
    updateSoundButton();
  });

  // --------------------------------------------------------------------------
  // 13. INITIALIZATION
  // --------------------------------------------------------------------------
  playerNameInput.value = localStorage.getItem(STORAGE_KEYS.PLAYER_NAME) || "Runner";
  updateSoundButton();
  updateHUD();
  showScreen("MENU");
  checkBackendHealth();
  requestAnimationFrame(gameLoop);
})();
