// Lightweight procedural Web Audio sound effects (no external audio files needed)
(function () {
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    tone(freq, duration, type = "sine", volume = 0.14, delay = 0, endFreq = null) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
      }
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playOpenCrate() {
      this.tone(330, 0.12, "triangle", 0.15, 0);
      this.tone(440, 0.14, "triangle", 0.15, 0.09);
      this.tone(587, 0.22, "triangle", 0.16, 0.18);
    }

    playChop() {
      this.tone(170, 0.09, "square", 0.12, 0, 70);
      this.tone(240, 0.08, "triangle", 0.12, 0.04, 140);
    }

    playLeaf() {
      this.tone(520, 0.08, "sine", 0.1, 0, 760);
      this.tone(660, 0.1, "sine", 0.09, 0.06, 880);
    }

    playCraft() {
      this.tone(392, 0.12, "triangle", 0.14, 0);
      this.tone(494, 0.12, "triangle", 0.14, 0.1);
      this.tone(587, 0.14, "triangle", 0.15, 0.2);
      this.tone(784, 0.24, "triangle", 0.16, 0.3);
    }

    playSplash() {
      this.tone(360, 0.15, "sine", 0.12, 0, 140);
      this.tone(260, 0.18, "triangle", 0.08, 0.05, 110);
    }

    playBite() {
      this.tone(660, 0.09, "sine", 0.16, 0, 880);
      this.tone(880, 0.14, "sine", 0.16, 0.1, 1046);
    }

    playCatch() {
      this.tone(523, 0.11, "triangle", 0.15, 0);
      this.tone(659, 0.11, "triangle", 0.15, 0.09);
      this.tone(784, 0.14, "triangle", 0.16, 0.18);
      this.tone(1046, 0.24, "sine", 0.16, 0.28);
    }

    playCookStart() {
      this.tone(290, 0.12, "sine", 0.1, 0, 380);
    }

    playCookDone() {
      this.tone(587, 0.12, "triangle", 0.15, 0);
      this.tone(740, 0.12, "triangle", 0.15, 0.1);
      this.tone(880, 0.26, "triangle", 0.16, 0.2);
    }

    playEat() {
      this.tone(420, 0.07, "triangle", 0.12, 0, 560);
      this.tone(520, 0.08, "triangle", 0.12, 0.09, 680);
    }

    playSharkBump() {
      this.tone(260, 0.14, "sine", 0.16, 0, 140);
      this.tone(180, 0.18, "triangle", 0.14, 0.08, 320);
    }

    playBuild() {
      this.tone(220, 0.08, "square", 0.09, 0, 150);
      this.tone(260, 0.08, "square", 0.09, 0.16, 170);
      this.tone(330, 0.1, "triangle", 0.12, 0.32);
      this.tone(523, 0.22, "triangle", 0.15, 0.46);
    }

    playWin() {
      const notes = [523, 659, 784, 1046, 784, 1046];
      const delays = [0, 0.12, 0.24, 0.36, 0.54, 0.68];
      notes.forEach((n, i) => {
        this.tone(n, i === notes.length - 1 ? 0.45 : 0.16, "triangle", 0.16, delays[i]);
      });
    }

    playHint() {
      this.tone(310, 0.1, "sine", 0.09, 0, 260);
    }
  }

  window.SoundFX = SoundFX;
})();
