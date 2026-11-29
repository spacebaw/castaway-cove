// Procedural Web Audio sound effects for Castaway Cove (flight, storm, crash & island survival)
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

    noise(duration, volume = 0.15, filterFreq = 800, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(filterFreq, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + duration + 0.02);
    }

    // Flight & Storm SFX
    playTakeoff() {
      this.tone(90, 0.9, "sawtooth", 0.08, 0, 165);
      this.noise(0.8, 0.07, 600, 0);
    }

    playThunder() {
      this.noise(0.55, 0.22, 420, 0);
      this.tone(110, 0.4, "sawtooth", 0.12, 0.02, 42);
    }

    playEngineHit() {
      this.noise(0.35, 0.2, 1100, 0);
      this.tone(240, 0.16, "square", 0.14, 0, 85);
      this.tone(880, 0.12, "square", 0.1, 0.14);
      this.tone(660, 0.12, "square", 0.1, 0.28);
    }

    playWarningBeep() {
      this.tone(840, 0.09, "square", 0.09, 0);
      this.tone(640, 0.09, "square", 0.09, 0.12);
    }

    playCrashLanding() {
      this.noise(0.9, 0.26, 520, 0);
      this.tone(130, 0.55, "sawtooth", 0.18, 0, 34);
      this.noise(0.5, 0.16, 1400, 0.12);
    }

    // Island Survival SFX
    playOpenCrate() {
      this.tone(260, 0.1, "triangle", 0.15, 0);
      this.tone(392, 0.12, "triangle", 0.15, 0.08);
      this.tone(523, 0.2, "triangle", 0.16, 0.17);
    }

    playChop() {
      this.noise(0.09, 0.2, 1300, 0);
      this.tone(145, 0.1, "square", 0.14, 0, 56);
    }

    playSwing() {
      this.noise(0.11, 0.12, 1600, 0);
      this.tone(240, 0.09, "triangle", 0.08, 0, 110);
    }

    playSwap() {
      this.tone(320, 0.05, "triangle", 0.08, 0, 440);
    }

    playLeaf() {
      this.noise(0.12, 0.11, 2200, 0);
      this.tone(480, 0.08, "sine", 0.08, 0.02, 700);
    }

    playCraft() {
      this.tone(330, 0.11, "triangle", 0.14, 0);
      this.tone(440, 0.11, "triangle", 0.14, 0.09);
      this.tone(554, 0.13, "triangle", 0.15, 0.18);
      this.tone(659, 0.24, "triangle", 0.16, 0.27);
    }

    playSplash() {
      this.noise(0.18, 0.13, 1400, 0);
      this.tone(320, 0.14, "sine", 0.11, 0, 125);
    }

    playBite() {
      this.noise(0.14, 0.16, 1500, 0);
      this.tone(520, 0.08, "sawtooth", 0.13, 0, 820);
      this.tone(860, 0.14, "triangle", 0.16, 0.08, 1120);
    }

    playNibble() {
      this.tone(360, 0.05, "sine", 0.08, 0, 290);
    }

    playReelTick(tension = 0) {
      const f = 420 + tension * 520;
      this.tone(f, 0.032, tension > 0.72 ? "sawtooth" : "triangle", 0.065, 0, f * 1.15);
    }

    playFishThrash() {
      this.noise(0.2, 0.17, 1300, 0);
      this.tone(210, 0.14, "sawtooth", 0.1, 0, 120);
    }

    playLineSnap() {
      this.tone(1100, 0.07, "sawtooth", 0.18, 0, 180);
      this.noise(0.16, 0.18, 2200, 0.02);
    }

    playHitMarker() {
      this.tone(980, 0.035, "square", 0.09, 0, 1450);
    }

    playCatch() {
      this.noise(0.16, 0.14, 1800, 0);
      this.tone(440, 0.1, "triangle", 0.15, 0);
      this.tone(587, 0.11, "triangle", 0.15, 0.09);
      this.tone(880, 0.22, "sine", 0.16, 0.18);
    }

    playCookStart() {
      this.noise(0.24, 0.09, 2600, 0);
      this.tone(260, 0.12, "sine", 0.09, 0, 340);
    }

    playCookDone() {
      this.tone(523, 0.11, "triangle", 0.14, 0);
      this.tone(659, 0.11, "triangle", 0.14, 0.09);
      this.tone(784, 0.24, "triangle", 0.16, 0.18);
    }

    playEat() {
      this.tone(360, 0.07, "triangle", 0.12, 0, 490);
      this.tone(460, 0.08, "triangle", 0.12, 0.09, 600);
    }

    playSharkBump() {
      this.noise(0.22, 0.18, 900, 0);
      this.tone(180, 0.18, "sawtooth", 0.14, 0, 90);
      this.tone(140, 0.18, "triangle", 0.12, 0.08, 220);
    }

    playBuild() {
      this.noise(0.07, 0.15, 900, 0);
      this.tone(190, 0.08, "square", 0.09, 0, 120);
      this.noise(0.07, 0.15, 900, 0.16);
      this.tone(240, 0.08, "square", 0.09, 0.16, 150);
      this.tone(330, 0.1, "triangle", 0.12, 0.32);
      this.tone(523, 0.22, "triangle", 0.15, 0.45);
    }

    playWin() {
      const notes = [440, 554, 659, 880, 659, 880];
      const delays = [0, 0.12, 0.24, 0.36, 0.54, 0.68];
      notes.forEach((n, i) => {
        this.tone(n, i === notes.length - 1 ? 0.5 : 0.16, "triangle", 0.16, delays[i]);
      });
    }

    playHint() {
      this.tone(280, 0.1, "sine", 0.09, 0, 220);
    }
  }

  window.SoundFX = SoundFX;
})();
