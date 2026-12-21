// Procedural Web Audio API synthesizer for turbines, afterburner, cannon, RWR, and carrier arrest.

export class AudioSynth {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.noiseGain = null;
    this.noiseFilter = null;
    this.volume = 0.65;
    this.unlocked = false;
    this.lastBeepTime = 0;
    this.lastGunTime = 0;
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Continuous turbine whine oscillators.
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;
      this.engineGain.connect(this.masterGain);

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 110;

      const engFilter = this.ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 420;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 218;

      this.engineOsc1.connect(engFilter);
      this.engineOsc2.connect(engFilter);
      engFilter.connect(this.engineGain);

      this.engineOsc1.start();
      this.engineOsc2.start();

      // Continuous broadband jet exhaust / afterburner roar.
      const bufferLen = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufferLen, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noiseSrc = this.ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      this.jetNoise = noiseBuf;
      noiseSrc.loop = true;

      this.noiseFilter = this.ctx.createBiquadFilter();
      this.noiseFilter.type = 'bandpass';
      this.noiseFilter.frequency.value = 240;
      this.noiseFilter.Q.value = 0.65;

      this.noiseGain = this.ctx.createGain();
      this.noiseGain.gain.value = 0.0;

      noiseSrc.connect(this.noiseFilter);
      this.noiseFilter.connect(this.noiseGain);
      this.noiseGain.connect(this.masterGain);
      noiseSrc.start();

      this.unlocked = true;
    } catch {
      this.unlocked = false;
    }
  }

  silenceAlerts() {
    if (!this.unlocked || !this.ctx || !this.engineGain || !this.noiseGain) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0.0, t, 0.08);
    this.noiseGain.gain.setTargetAtTime(0.0, t, 0.08);
  }

  updateContinuous(state, physics, warnings) {
    if (!this.unlocked || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const active = state === 'DECK_READY' || state === 'CATAPULT_ROLL' || state === 'FLYING';
    if (!active) {
      this.silenceAlerts();
      return;
    }

    const thr = physics.throttle;
    const ab = physics.afterburner ? 1 : 0;
    const pitchBase = 92 + thr * 145 + ab * 55 + Math.min(80, physics.iasKts * 0.12);
    this.engineOsc1.frequency.setTargetAtTime(pitchBase, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(pitchBase * 1.98, t, 0.06);
    this.engineGain.gain.setTargetAtTime(0.03 + thr * 0.06 + ab * 0.04, t, 0.08);

    this.noiseFilter.frequency.setTargetAtTime(180 + thr * 420 + ab * 360, t, 0.08);
    this.noiseGain.gain.setTargetAtTime(0.02 + thr * 0.08 + ab * 0.14, t, 0.08);

    // Warning tones only during active flying state (never on LANDED or CRASHED).
    if (state !== 'FLYING') return;
    if (t - this.lastBeepTime > 0.42) {
      if (warnings.missileInbound) {
        this.playTone(1180, 0.09, 'square', 0.12);
        this.lastBeepTime = t;
      } else if (warnings.stall) {
        this.playTone(320, 0.16, 'sawtooth', 0.11);
        this.lastBeepTime = t;
      } else if (warnings.redCeiling) {
        this.playTone(880, 0.1, 'triangle', 0.09);
        this.lastBeepTime = t + 0.15;
      }
    }
  }

  playTone(freq, duration, type = 'sine', gainVal = 0.1) {
    if (!this.unlocked || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  playFlyby(lateral, distance, missile=false) {
    if (!this.unlocked || !this.ctx || !this.jetNoise) return;
    const t=this.ctx.currentTime;
    if (t-(this.lastFlyby??-1)<.32) return;
    this.lastFlyby=t;
    const pan=this.ctx.createStereoPanner();
    const band=this.ctx.createBiquadFilter(), gain=this.ctx.createGain();
    const noise=this.ctx.createBufferSource();
    noise.buffer=this.jetNoise;
    const side=Math.max(-.93,Math.min(.93,lateral/52));
    const duration=missile?.46:.89;
    pan.pan.setValueAtTime(side*.3,t);
    pan.pan.linearRampToValueAtTime(side,t+duration*.42);
    band.type='bandpass';band.Q.value=missile?2.3:.78;
    band.frequency.setValueAtTime(missile?3200:1750,t);
    band.frequency.exponentialRampToValueAtTime(missile?680:160,t+duration);
    gain.gain.setValueAtTime(.001,t);
    gain.gain.exponentialRampToValueAtTime(.45*(1-Math.min(115,distance)/166),t+duration*.17);
    gain.gain.exponentialRampToValueAtTime(.001,t+duration);
    noise.connect(band).connect(pan).connect(gain).connect(this.masterGain);
    noise.start(t);noise.stop(t+duration+.01);
  }

  playGunShot() {
    if (!this.unlocked || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (t - this.lastGunTime < 0.055) return;
    this.lastGunTime = t;
    this.playTone(150 + Math.random() * 25, 0.05, 'sawtooth', 0.09);
  }

  playMissileLaunch() {
    this.playTone(620, 0.22, 'sawtooth', 0.12);
    this.playTone(220, 0.35, 'triangle', 0.14);
  }

  playFlare() {
    this.playTone(1450, 0.06, 'square', 0.08);
  }

  playRingPass() {
    this.playTone(720, 0.09, 'sine', 0.11);
    setTimeout(() => this.playTone(1040, 0.14, 'sine', 0.1), 65);
  }

  playExplosion() {
    this.playTone(85, 0.42, 'sawtooth', 0.22);
    this.playTone(48, 0.55, 'triangle', 0.2);
  }

  playArrest() {
    this.playTone(120, 0.25, 'triangle', 0.2);
    setTimeout(() => this.playTone(660, 0.16, 'sine', 0.11), 120);
  }

  playBolter() {
    this.playTone(190, 0.18, 'sawtooth', 0.16);
    setTimeout(() => this.playTone(380, 0.28, 'sawtooth', 0.14), 90);
  }

  playReconComplete() {
    this.playTone(587, 0.1, 'sine', 0.12);
    setTimeout(() => this.playTone(880, 0.14, 'sine', 0.12), 80);
    setTimeout(() => this.playTone(1174, 0.2, 'sine', 0.11), 160);
  }

  playCeilingRaise() {
    this.playTone(440, 0.14, 'triangle', 0.11);
    setTimeout(() => this.playTone(660, 0.22, 'triangle', 0.11), 110);
  }

  playSubsystemWarn() {
    this.playTone(520, 0.12, 'square', 0.10);
  }
}
