import { soundFX } from "./soundFx";
import type { HudSnapshot, RunSummary } from "../types/game";

interface Obstacle {
  type: "laser_pylon" | "cyber_crate" | "hover_drone" | "plasma_gate";
  x: number;
  y: number;
  baseY: number;
  width: number;
  height: number;
  phase: number;
}

interface Coin {
  x: number;
  y: number;
  radius: number;
  spin: number;
  collected: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface Building {
  x: number;
  width: number;
  height: number;
  accentColor: string;
  windows: number;
}

const WORLD = {
  WIDTH: 1200,
  HEIGHT: 580,
  GROUND_Y: 475,
  GRAVITY: 2250,
  JUMP_VELOCITY: -820,
  DOUBLE_JUMP_VELOCITY: -730,
  BASE_SPEED: 390,
  MAX_SPEED: 940,
  SPEED_ACCEL: 9.5,
};

function generateSkyline(
  count: number,
  minH: number,
  maxH: number,
  minW: number,
  maxW: number
): Building[] {
  const items: Building[] = [];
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

export class NeonSprintEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (hud: HudSnapshot) => void;
  private onGameOver: (summary: RunSummary) => void;

  private rafId: number | null = null;
  private mode: "AMBIENT" | "PLAYING" | "PAUSED" | "GAME_OVER" = "AMBIENT";

  private score = 0;
  private distanceScore = 0;
  private coinBonus = 0;
  private coinsCollected = 0;
  private bestScore = 0;
  private speed = WORLD.BASE_SPEED;
  private peakMultiplier = 1.0;
  private time = 0;
  private lastFrameTime = 0;
  private nextMilestone = 500;
  private obstacleTimer = 0.85;

  private player = {
    x: 155,
    y: WORLD.GROUND_Y - 68,
    width: 44,
    height: 68,
    vy: 0,
    onGround: true,
    jumpsRemaining: 2,
    runCycle: 0,
    squashY: 1,
    trail: [] as Array<{ x: number; y: number }>,
  };

  private obstacles: Obstacle[] = [];
  private coins: Coin[] = [];
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];

  private stars = Array.from({ length: 55 }, () => ({
    x: Math.random() * WORLD.WIDTH,
    y: Math.random() * (WORLD.GROUND_Y - 120),
    radius: 0.8 + Math.random() * 1.8,
    twinkleOffset: Math.random() * Math.PI * 2,
  }));

  private clouds = Array.from({ length: 7 }, (_, i) => ({
    x: (i * 210) % WORLD.WIDTH,
    y: 55 + Math.random() * 150,
    width: 140 + Math.random() * 130,
    height: 26 + Math.random() * 20,
    speedFactor: 0.08 + Math.random() * 0.07,
  }));

  private farBuildings = generateSkyline(16, 110, 230, 75, 115);
  private nearBuildings = generateSkyline(13, 85, 195, 95, 145);

  constructor(
    canvas: HTMLCanvasElement,
    initialBestScore: number,
    onHudUpdate: (hud: HudSnapshot) => void,
    onGameOver: (summary: RunSummary) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Could not initialize 2D canvas context.");
    }
    this.ctx = context;
    this.bestScore = initialBestScore;
    this.onHudUpdate = onHudUpdate;
    this.onGameOver = onGameOver;
  }

  public setBestScore(best: number): void {
    if (best > this.bestScore) {
      this.bestScore = best;
      this.emitHud();
    }
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;
      const dt = Math.min(rawDt, 0.05);
      this.time += dt;

      if (this.mode !== "PAUSED") {
        this.updateAmbient(dt);
      }
      if (this.mode === "PLAYING") {
        this.updateGameplay(dt);
      } else if (this.mode === "GAME_OVER") {
        this.updateParticles(dt);
      }

      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public startRun(): void {
    this.score = 0;
    this.distanceScore = 0;
    this.coinBonus = 0;
    this.coinsCollected = 0;
    this.speed = WORLD.BASE_SPEED;
    this.peakMultiplier = 1.0;
    this.nextMilestone = 500;
    this.obstacleTimer = 0.85;

    this.player.y = WORLD.GROUND_Y - this.player.height;
    this.player.vy = 0;
    this.player.onGround = true;
    this.player.jumpsRemaining = 2;
    this.player.runCycle = 0;
    this.player.squashY = 1;
    this.player.trail = [];

    this.obstacles = [];
    this.coins = [];
    this.particles = [];
    this.floatingTexts = [];

    this.mode = "PLAYING";
    this.lastFrameTime = performance.now();
    soundFX.init();
    this.emitHud();
  }

  public setAmbient(): void {
    this.mode = "AMBIENT";
    this.obstacles = [];
    this.coins = [];
    this.player.y = WORLD.GROUND_Y - this.player.height;
    this.player.vy = 0;
    this.player.onGround = true;
  }

  public pause(): void {
    if (this.mode === "PLAYING") {
      this.mode = "PAUSED";
    }
  }

  public resume(): void {
    if (this.mode === "PAUSED") {
      this.lastFrameTime = performance.now();
      this.mode = "PLAYING";
    }
  }

  public jump(): void {
    if (this.mode !== "PLAYING") return;

    if (this.player.onGround) {
      this.player.vy = WORLD.JUMP_VELOCITY;
      this.player.onGround = false;
      this.player.jumpsRemaining = 1;
      this.player.squashY = 1.18;
      soundFX.jump(false);
      this.spawnBurst(this.player.x + this.player.width / 2, WORLD.GROUND_Y, "#00f0ff", 10);
    } else if (this.player.jumpsRemaining > 0) {
      this.player.vy = WORLD.DOUBLE_JUMP_VELOCITY;
      this.player.jumpsRemaining = 0;
      this.player.squashY = 1.15;
      soundFX.jump(true);
      this.spawnBurst(
        this.player.x + this.player.width / 2,
        this.player.y + this.player.height,
        "#22ff88",
        12
      );
    }
  }

  private getDifficultyLabel(mult: number): string {
    if (mult >= 2.0) return "Overclock";
    if (mult >= 1.6) return "Hyperdrive";
    if (mult >= 1.3) return "Accelerating";
    return "Cruising";
  }

  private emitHud(): void {
    const mult = this.speed / WORLD.BASE_SPEED;
    this.onHudUpdate({
      score: Math.floor(this.score),
      coins: this.coinsCollected,
      bestScore: this.bestScore,
      speedMultiplier: mult,
      difficultyLabel: this.getDifficultyLabel(mult),
    });
  }

  private triggerGameOver(): void {
    this.mode = "GAME_OVER";
    soundFX.crash();
    this.spawnBurst(
      this.player.x + this.player.width / 2,
      this.player.y + this.player.height / 2,
      "#ff6b2b",
      26
    );

    const finalScore = Math.floor(this.score);
    const isNewBest = finalScore > this.bestScore;
    if (isNewBest) {
      this.bestScore = finalScore;
    }

    this.onGameOver({
      finalScore,
      bestScore: this.bestScore,
      coins: this.coinsCollected,
      peakMultiplier: this.peakMultiplier,
      isNewBest,
    });
  }

  private spawnObstaclePattern(): void {
    const roll = Math.random();
    const spawnX = WORLD.WIDTH + 60;

    if (roll < 0.32) {
      this.obstacles.push({
        type: "laser_pylon",
        x: spawnX,
        y: WORLD.GROUND_Y - 76,
        baseY: WORLD.GROUND_Y - 76,
        width: 34,
        height: 76,
        phase: 0,
      });
      this.spawnCoinArc(spawnX + 17, WORLD.GROUND_Y - 145, 3);
    } else if (roll < 0.6) {
      this.obstacles.push({
        type: "cyber_crate",
        x: spawnX,
        y: WORLD.GROUND_Y - 52,
        baseY: WORLD.GROUND_Y - 52,
        width: 66,
        height: 52,
        phase: 0,
      });
      this.spawnCoinLine(spawnX + 100, WORLD.GROUND_Y - 40, 3);
    } else if (roll < 0.84) {
      this.obstacles.push({
        type: "hover_drone",
        x: spawnX,
        y: WORLD.GROUND_Y - 92,
        baseY: WORLD.GROUND_Y - 92,
        width: 56,
        height: 36,
        phase: Math.random() * Math.PI * 2,
      });
      this.spawnCoinArc(spawnX + 28, WORLD.GROUND_Y - 160, 3);
    } else {
      this.obstacles.push({
        type: "plasma_gate",
        x: spawnX,
        y: WORLD.GROUND_Y - 64,
        baseY: WORLD.GROUND_Y - 64,
        width: 54,
        height: 64,
        phase: 0,
      });
      this.spawnCoinArc(spawnX + 27, WORLD.GROUND_Y - 140, 4);
    }
  }

  private spawnCoinArc(centerX: number, peakY: number, count: number): void {
    const spacing = 42;
    const startX = centerX - ((count - 1) * spacing) / 2;
    for (let i = 0; i < count; i++) {
      const norm = count > 1 ? (i / (count - 1)) * 2 - 1 : 0;
      const offsetY = norm * norm * 28;
      this.coins.push({
        x: startX + i * spacing,
        y: peakY + offsetY,
        radius: 13,
        spin: i * 0.6,
        collected: false,
      });
    }
  }

  private spawnCoinLine(startX: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.coins.push({
        x: startX + i * 42,
        y,
        radius: 13,
        spin: i * 0.5,
        collected: false,
      });
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 70 + Math.random() * 240;
      this.particles.push({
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

  private updateGameplay(dt: number): void {
    this.speed = Math.min(WORLD.MAX_SPEED, this.speed + WORLD.SPEED_ACCEL * dt);
    const mult = this.speed / WORLD.BASE_SPEED;
    this.peakMultiplier = Math.max(this.peakMultiplier, mult);

    this.distanceScore += dt * 28 * mult;
    this.score = this.distanceScore + this.coinBonus;

    if (this.score >= this.nextMilestone) {
      soundFX.milestone();
      this.floatingTexts.push({
        x: this.player.x + 20,
        y: this.player.y - 22,
        text: `${this.nextMilestone} PTS`,
        color: "#00f0ff",
        life: 1.0,
      });
      this.nextMilestone += 500;
    }

    this.player.vy += WORLD.GRAVITY * dt;
    this.player.y += this.player.vy * dt;

    if (this.player.y >= WORLD.GROUND_Y - this.player.height) {
      if (!this.player.onGround) {
        this.player.squashY = 0.84;
      }
      this.player.y = WORLD.GROUND_Y - this.player.height;
      this.player.vy = 0;
      this.player.onGround = true;
      this.player.jumpsRemaining = 2;
    }

    this.player.squashY += (1 - this.player.squashY) * Math.min(1, dt * 14);
    this.player.runCycle += dt * (this.speed * 0.032);

    this.player.trail.unshift({
      x: this.player.x + 10,
      y: this.player.y + this.player.height * 0.45,
    });
    if (this.player.trail.length > 8) this.player.trail.pop();
    for (let i = 0; i < this.player.trail.length; i++) {
      this.player.trail[i].x -= this.speed * dt * 0.5;
    }

    this.obstacleTimer -= dt;
    if (this.obstacleTimer <= 0) {
      this.spawnObstaclePattern();
      const minGap = Math.max(0.68, 1.35 - (mult - 1) * 0.32);
      const maxGap = Math.max(1.05, 1.95 - (mult - 1) * 0.35);
      this.obstacleTimer = minGap + Math.random() * (maxGap - minGap);
    }

    const hitbox = {
      x: this.player.x + 8,
      y: this.player.y + 6,
      width: this.player.width - 16,
      height: this.player.height - 10,
    };

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      obs.x -= this.speed * dt;
      if (obs.type === "hover_drone") {
        obs.y = obs.baseY + Math.sin(this.time * 4.5 + obs.phase) * 10;
      }

      if (
        hitbox.x < obs.x + obs.width - 4 &&
        hitbox.x + hitbox.width > obs.x + 4 &&
        hitbox.y < obs.y + obs.height - 4 &&
        hitbox.y + hitbox.height > obs.y + 4
      ) {
        this.triggerGameOver();
        return;
      }

      if (obs.x + obs.width < -60) {
        this.obstacles.splice(i, 1);
      }
    }

    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.x -= this.speed * dt;
      c.spin += dt * 6;

      const dx = this.player.x + this.player.width / 2 - c.x;
      const dy = this.player.y + this.player.height / 2 - c.y;
      if (!c.collected && dx * dx + dy * dy < (c.radius + 24) * (c.radius + 24)) {
        c.collected = true;
        this.coinsCollected += 1;
        this.coinBonus += 25;
        soundFX.coin();
        this.spawnBurst(c.x, c.y, "#22ff88", 12);
        this.floatingTexts.push({
          x: c.x,
          y: c.y - 12,
          text: "+25",
          color: "#22ff88",
          life: 0.75,
        });
      }

      if (c.collected || c.x < -50) {
        this.coins.splice(i, 1);
      }
    }

    this.updateParticles(dt);
    this.emitHud();
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 42 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  private updateAmbient(dt: number): void {
    const ambientSpeed = this.mode === "PLAYING" ? this.speed : 120;
    this.scrollSkyline(this.farBuildings, ambientSpeed * 0.16 * dt);
    this.scrollSkyline(this.nearBuildings, ambientSpeed * 0.36 * dt);

    if (this.mode === "AMBIENT") {
      this.player.runCycle += dt * 11;
    }

    for (const cloud of this.clouds) {
      cloud.x -= ambientSpeed * cloud.speedFactor * dt;
      if (cloud.x + cloud.width < -20) {
        cloud.x = WORLD.WIDTH + 30;
      }
    }
  }

  private scrollSkyline(buildings: Building[], deltaX: number): void {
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

  private render(): void {
    const ctx = this.ctx;

    const skyGrad = ctx.createLinearGradient(0, 0, 0, WORLD.HEIGHT);
    skyGrad.addColorStop(0, "#040814");
    skyGrad.addColorStop(0.55, "#091533");
    skyGrad.addColorStop(1, "#0f224d");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, WORLD.WIDTH, WORLD.HEIGHT);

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

    for (const star of this.stars) {
      const alpha = 0.35 + 0.45 * Math.sin(this.time * 2 + star.twinkleOffset);
      ctx.fillStyle = `rgba(210, 235, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const cloud of this.clouds) {
      ctx.fillStyle = "rgba(36, 75, 145, 0.22)";
      ctx.beginPath();
      ctx.roundRect(cloud.x, cloud.y, cloud.width, cloud.height, cloud.height / 2);
      ctx.fill();
    }

    this.drawSkyline(this.farBuildings, "#0b1736", 0.35);
    this.drawSkyline(this.nearBuildings, "#102048", 0.75);
    this.drawTrack();
    this.drawCoins();
    this.drawObstacles();
    this.drawPlayer();
    this.drawParticles();
  }

  private drawSkyline(buildings: Building[], bodyColor: string, windowAlpha: number): void {
    const ctx = this.ctx;
    for (const b of buildings) {
      const topY = WORLD.GROUND_Y - b.height;
      ctx.fillStyle = bodyColor;
      ctx.fillRect(b.x, topY, b.width, b.height);

      ctx.fillStyle = b.accentColor;
      ctx.globalAlpha = windowAlpha * 0.65;
      ctx.fillRect(b.x, topY, b.width, 3);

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

  private drawTrack(): void {
    const ctx = this.ctx;
    ctx.fillStyle = "#060c1d";
    ctx.fillRect(0, WORLD.GROUND_Y, WORLD.WIDTH, WORLD.HEIGHT - WORLD.GROUND_Y);

    ctx.save();
    ctx.shadowColor = "#00f0ff";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "#00f0ff";
    ctx.fillRect(0, WORLD.GROUND_Y, WORLD.WIDTH, 3);
    ctx.restore();

    const gridSpacing = 80;
    const activeSpeed = this.mode === "PLAYING" ? this.speed : 120;
    const offset = (this.time * activeSpeed) % gridSpacing;
    ctx.strokeStyle = "rgba(0, 240, 255, 0.16)";
    ctx.lineWidth = 1.5;
    for (let x = -offset; x < WORLD.WIDTH + gridSpacing; x += gridSpacing) {
      ctx.beginPath();
      ctx.moveTo(x, WORLD.GROUND_Y + 3);
      ctx.lineTo(x - 45, WORLD.HEIGHT);
      ctx.stroke();
    }
  }

  private drawPlayer(): void {
    const ctx = this.ctx;
    for (let i = 0; i < this.player.trail.length; i++) {
      const t = this.player.trail[i];
      const alpha = (1 - i / this.player.trail.length) * 0.28;
      ctx.fillStyle = `rgba(0, 240, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 12 - i * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    const centerX = this.player.x + this.player.width / 2;
    const bottomY = this.player.y + this.player.height;
    ctx.translate(centerX, bottomY);
    ctx.scale(1 / Math.sqrt(this.player.squashY), this.player.squashY);

    const legSwing = this.player.onGround ? Math.sin(this.player.runCycle) * 13 : 8;
    const armSwing = this.player.onGround ? -Math.sin(this.player.runCycle) * 11 : -10;

    ctx.strokeStyle = "#0ea5e9";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-4, -24);
    ctx.lineTo(-4 - legSwing, -4);
    ctx.stroke();

    ctx.strokeStyle = "#00f0ff";
    ctx.beginPath();
    ctx.moveTo(4, -24);
    ctx.lineTo(4 + legSwing, -4);
    ctx.stroke();

    ctx.fillStyle = "#10234d";
    ctx.strokeStyle = "#00f0ff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-14, -48, 28, 28, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#22ff88";
    ctx.fillRect(-3, -42, 9, 14);

    ctx.strokeStyle = "#22ff88";
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(4, -42);
    ctx.lineTo(12 + armSwing * 0.6, -26);
    ctx.stroke();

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

  private drawObstacles(): void {
    const ctx = this.ctx;
    for (const obs of this.obstacles) {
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
        ctx.fillStyle = "#ffae42";
        ctx.beginPath();
        ctx.arc(obs.x + 16, obs.y + obs.height / 2, 6, 0, Math.PI * 2);
        ctx.fill();
      } else {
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

  private drawCoins(): void {
    const ctx = this.ctx;
    for (const c of this.coins) {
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

  private drawParticles(): void {
    const ctx = this.ctx;
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    ctx.font = "700 15px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    for (const ft of this.floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;
  }
}
