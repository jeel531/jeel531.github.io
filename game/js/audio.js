(function () {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.engineOsc = null;
      this.engineGain = null;
      this.sirenOsc = null;
      this.sirenGain = null;
      this.noiseBuf = null;
      this.started = false;
      this.muted = false;
      this.sirenPhase = 0;
    }

    init() {
      if (this.started) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.28;
        this.master.connect(this.ctx.destination);

        // Pre-build 1s noise buffer for gunshots & car crashes
        const len = this.ctx.sampleRate;
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const ch = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;

        // Continuous car engine oscillator
        this.engineOsc = this.ctx.createOscillator();
        this.engineOsc.type = 'sawtooth';
        this.engineOsc.frequency.value = 55;
        const engFilter = this.ctx.createBiquadFilter();
        engFilter.type = 'lowpass';
        engFilter.frequency.value = 260;
        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0;
        this.engineOsc.connect(engFilter);
        engFilter.connect(this.engineGain);
        this.engineGain.connect(this.master);
        this.engineOsc.start();

        // Police siren oscillator
        this.sirenOsc = this.ctx.createOscillator();
        this.sirenOsc.type = 'triangle';
        this.sirenOsc.frequency.value = 640;
        this.sirenGain = this.ctx.createGain();
        this.sirenGain.gain.value = 0;
        this.sirenOsc.connect(this.sirenGain);
        this.sirenGain.connect(this.master);
        this.sirenOsc.start();

        this.started = true;
      } catch (_) {}
    }

    setMuted(muted) {
      this.muted = muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(muted ? 0 : 0.28, this.ctx.currentTime, 0.04);
      }
    }

    updateContinuous(dt, inCar, speedRatio, policeActive) {
      if (!this.started || !this.ctx) return;
      const now = this.ctx.currentTime;

      const targetEngGain = inCar ? (0.07 + Math.min(1, speedRatio) * 0.12) : 0;
      const targetEngFreq = 48 + Math.min(1.4, speedRatio) * 125;
      this.engineGain.gain.setTargetAtTime(targetEngGain, now, 0.06);
      this.engineOsc.frequency.setTargetAtTime(targetEngFreq, now, 0.06);

      if (policeActive) {
        this.sirenPhase += dt * 3.4;
        const sirenHz = 620 + Math.sin(this.sirenPhase) * 210;
        this.sirenOsc.frequency.setTargetAtTime(sirenHz, now, 0.03);
        this.sirenGain.gain.setTargetAtTime(0.055, now, 0.08);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.1);
      }
    }

    playShot(weaponType) {
      if (!this.started || !this.ctx || this.muted || !this.noiseBuf) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = weaponType === 'shotgun' ? 520 : weaponType === 'ak47' ? 880 : 1200;
      filter.Q.value = 1.1;

      const g = this.ctx.createGain();
      const dur = weaponType === 'shotgun' ? 0.18 : 0.09;
      const vol = weaponType === 'shotgun' ? 0.52 : weaponType === 'ak47' ? 0.34 : 0.28;
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.master);
      src.start(now);
      src.stop(now + dur);
    }

    playCrash(intensity) {
      if (!this.started || !this.ctx || this.muted || !this.noiseBuf) return;
      const now = this.ctx.currentTime;
      const power = Math.min(1, Math.max(0.25, intensity || 0.6));

      // Low thud
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.24);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.55 * power, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(og);
      og.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.26);

      // Metallic crunch
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 650;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.45 * power, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      src.connect(f);
      f.connect(ng);
      ng.connect(this.master);
      src.start(now);
      src.stop(now + 0.23);
    }

    playChime(high) {
      if (!this.started || !this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const freqs = high ? [523, 659, 784, 1046] : [440, 620];
      freqs.forEach((hz, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = hz;
        const g = this.ctx.createGain();
        const t0 = now + idx * 0.065;
        g.gain.setValueAtTime(0.18, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t0);
        osc.stop(t0 + 0.19);
      });
    }
  }

  window.JVAudio = new SoundEngine();
})();
