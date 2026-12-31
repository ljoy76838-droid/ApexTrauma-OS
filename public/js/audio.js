class ClinicalAudio {
  constructor() {
    this.enabled = false;
    this.ctx = null;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this._ensureContext();
      this.playTone(660, 0.08, 0.06);
    }
    return this.enabled;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  playTone(freq = 880, duration = 0.12, gainVal = 0.06, delay = 0) {
    if (!this.enabled) return;
    this._ensureContext();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playCritical() {
    if (!this.enabled) return;
    this.playTone(920, 0.11, 0.07, 0);
    this.playTone(920, 0.11, 0.07, 0.17);
    this.playTone(740, 0.16, 0.06, 0.34);
  }

  playSoft() {
    if (!this.enabled) return;
    this.playTone(540, 0.09, 0.04, 0);
  }
}

export const clinicalAudio = new ClinicalAudio();
