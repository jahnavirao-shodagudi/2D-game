class ArcadeSoundFX {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    if (typeof window !== "undefined") {
      this.muted = localStorage.getItem("neon_sprint_muted") === "true";
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(value: boolean): void {
    this.muted = value;
    if (typeof window !== "undefined") {
      localStorage.setItem("neon_sprint_muted", String(value));
    }
  }

  public init(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = "sine",
    volume = 0.14
  ): void {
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
  }

  public jump(isDouble = false): void {
    if (isDouble) {
      this.playTone(360, 740, 0.16, "triangle", 0.16);
    } else {
      this.playTone(220, 520, 0.14, "triangle", 0.15);
    }
  }

  public coin(): void {
    this.playTone(760, 1180, 0.09, "sine", 0.12);
    window.setTimeout(() => this.playTone(1180, 1480, 0.1, "sine", 0.1), 55);
  }

  public crash(): void {
    this.playTone(180, 48, 0.35, "sawtooth", 0.22);
  }

  public milestone(): void {
    this.playTone(523, 659, 0.1, "triangle", 0.1);
    window.setTimeout(() => this.playTone(659, 784, 0.14, "triangle", 0.12), 80);
  }
}

export const soundFX = new ArcadeSoundFX();
