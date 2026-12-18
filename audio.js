/* Procedural WebAudio Synth for Orbit Bastion (Zero external audio files) */
(function () {
  class BastionAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    ensure() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setMuted(flag) {
      this.muted = !!flag;
    }

    tone(freq, dur, type = "sine", vol = 0.08, slideTo = null) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    }

    shoot(tier) {
      const base = 520 + Math.min(tier, 5) * 90;
      this.tone(base, 0.055, "triangle", 0.035, base * 0.62);
    }

    build() {
      this.tone(330, 0.08, "sine", 0.08, 495);
    }

    merge(tier) {
      const root = 360 + tier * 75;
      this.tone(root, 0.14, "triangle", 0.11, root * 1.5);
      setTimeout(() => this.tone(root * 1.5, 0.16, "sine", 0.09, root * 2), 60);
    }

    pulse() {
      this.tone(240, 0.32, "sawtooth", 0.1, 70);
      this.tone(540, 0.24, "sine", 0.08, 180);
    }

    hitCore() {
      this.tone(150, 0.18, "sawtooth", 0.12, 65);
    }

    waveClear() {
      [523.25, 659.25, 783.99].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.16, "triangle", 0.09), i * 75);
      });
    }

    gameOver() {
      [330, 260, 195].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.22, "sawtooth", 0.09, f * 0.8), i * 110);
      });
    }
  }

  window.BastionAudio = BastionAudio;
})();
