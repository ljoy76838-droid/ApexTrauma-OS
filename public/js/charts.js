// Real-time 60fps HiDPI Physiological Waveform Engine
// Synthesizes Lead II ECG (P-QRS-T), SpO2 Plethysmograph, and ABP Arterial Pressure

function ecgSample(phase) {
  // Normalized phase 0..1 for one cardiac cycle
  const p = phase - Math.floor(phase);
  // P wave
  const pWave = 0.14 * Math.exp(-Math.pow((p - 0.16) / 0.032, 2));
  // Q dip
  const qWave = -0.16 * Math.exp(-Math.pow((p - 0.275) / 0.011, 2));
  // R spike
  const rWave = 0.96 * Math.exp(-Math.pow((p - 0.30) / 0.012, 2));
  // S dip
  const sWave = -0.32 * Math.exp(-Math.pow((p - 0.325) / 0.014, 2));
  // T wave
  const tWave = 0.26 * Math.exp(-Math.pow((p - 0.56) / 0.055, 2));
  return pWave + qWave + rWave + sWave + tWave;
}

function plethSample(phase) {
  const p = phase - Math.floor(phase);
  const rise = 0.72 * Math.exp(-Math.pow((p - 0.28) / 0.085, 2));
  const dicrotic = 0.34 * Math.exp(-Math.pow((p - 0.50) / 0.095, 2));
  return rise + dicrotic - 0.22;
}

function abpSample(phase, sbp = 115, dbp = 72) {
  const p = phase - Math.floor(phase);
  const pulse = Math.max(0.2, Math.min(1.15, (sbp - dbp) / 48));
  const systolic = 0.78 * Math.exp(-Math.pow((p - 0.24) / 0.072, 2));
  const notchDip = -0.12 * Math.exp(-Math.pow((p - 0.42) / 0.025, 2));
  const diastolic = 0.36 * Math.exp(-Math.pow((p - 0.54) / 0.14, 2));
  return (systolic + notchDip + diastolic - 0.24) * pulse;
}

export class WaveformManager {
  constructor() {
    this.monitors = new Map(); // key -> { canvas, type, getPatient, buffer, sweepX, phase, lastW, lastH }
    this.running = false;
    this.frozen = false;
    this.rafId = null;
    this.lastTime = 0;
  }

  register(key, canvas, type, getPatient) {
    if (!canvas) return;
    const existing = this.monitors.get(key);
    this.monitors.set(key, {
      canvas,
      ctx: canvas.getContext('2d'),
      type,
      getPatient,
      buffer: existing ? existing.buffer : [],
      sweepX: existing ? existing.sweepX : 0,
      phase: existing ? existing.phase : Math.random(),
      lastW: 0,
      lastH: 0
    });
    if (!this.running) this.start();
  }

  prune(activeKeys) {
    for (const key of this.monitors.keys()) {
      if (!activeKeys.has(key)) this.monitors.delete(key);
    }
    if (this.monitors.size === 0) this.stop();
  }

  clearAll() {
    this.monitors.clear();
    this.stop();
  }

  setFrozen(val) {
    this.frozen = Boolean(val);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.06, Math.max(0.008, (now - this.lastTime) / 1000));
      this.lastTime = now;
      if (!this.frozen) {
        this.renderFrame(dt);
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  renderFrame(dt) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const m of this.monitors.values()) {
      const rect = m.canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) continue;

      const w = Math.floor(rect.width);
      const h = Math.floor(rect.height);
      if (w !== m.lastW || h !== m.lastH) {
        m.lastW = w;
        m.lastH = h;
        m.canvas.width = Math.floor(w * dpr);
        m.canvas.height = Math.floor(h * dpr);
        m.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        m.buffer = new Float32Array(w);
        m.sweepX = 0;
      }

      const pt = m.getPatient();
      const hr = pt?.vitals?.hr || 72;
      const sbp = pt?.vitals?.sbp || 118;
      const dbp = pt?.vitals?.dbp || 74;
      const speedPx = 68; // pixels per second
      const steps = Math.max(1, Math.min(6, Math.round(speedPx * dt)));
      const beatsPerSec = hr / 60;
      const phaseStep = (beatsPerSec * dt) / steps;

      for (let s = 0; s < steps; s++) {
        m.phase += phaseStep;
        let val = 0;
        if (m.type === 'ecg') val = ecgSample(m.phase);
        else if (m.type === 'spo2') val = plethSample(m.phase);
        else val = abpSample(m.phase, sbp, dbp);

        m.sweepX = (m.sweepX + 1) % w;
        m.buffer[m.sweepX] = val;
      }

      const ctx = m.ctx;
      ctx.clearRect(0, 0, w, h);

      // Subtle reference horizontal guide line
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.56);
      ctx.lineTo(w, h * 0.56);
      ctx.stroke();

      const color = m.type === 'ecg' ? '#22c55e' : m.type === 'spo2' ? '#38bdf8' : '#f87171';
      const midY = m.type === 'ecg' ? h * 0.64 : h * 0.58;
      const amp = m.type === 'ecg' ? h * 0.48 : h * 0.42;
      const gap = 14;

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.65;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // Draw pre-sweep segment
      ctx.beginPath();
      let started = false;
      for (let x = 0; x < w; x++) {
        const dist = (x - m.sweepX + w) % w;
        if (dist > 0 && dist < gap) {
          started = false;
          continue;
        }
        const y = midY - m.buffer[x] * amp;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();

      // Bright phosphor tip dot at sweep head
      const tipY = midY - m.buffer[m.sweepX] * amp;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(m.sweepX, tipY, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
