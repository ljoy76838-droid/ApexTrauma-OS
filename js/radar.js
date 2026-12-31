// Interactive Real-Time Blood Radar Canvas
// Renders regional blood hubs, compatibility highlights, moving blood couriers/drones, and inbound EMS units

export class BloodRadarCanvas {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSelectBank = options.onSelectBank || (() => {});
    this.getState = options.getState || (() => null);
    this.sweepAngle = 0;
    this.rafId = null;
    this.lastTime = 0;
    this.bankHitAreas = [];
    this.selectedBankId = null;
    this.filterBloodType = 'O-';

    this._handleClick = this._handleClick.bind(this);
    this.canvas.addEventListener('click', this._handleClick);
    this.start();
  }

  setSelection({ bankId, bloodType }) {
    if (bankId !== undefined) this.selectedBankId = bankId;
    if (bloodType !== undefined) this.filterBloodType = bloodType;
  }

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.canvas.removeEventListener('click', this._handleClick);
  }

  _handleClick(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    for (const hit of this.bankHitAreas) {
      const dx = x - hit.x;
      const dy = y - hit.y;
      if (dx * dx + dy * dy <= 22 * 22) {
        this.selectedBankId = hit.id;
        this.onSelectBank(hit.id);
        return;
      }
    }
  }

  start() {
    this.lastTime = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.06, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.sweepAngle = (this.sweepAngle + dt * 0.72) % (Math.PI * 2);
      this.draw();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  draw() {
    const state = this.getState();
    if (!state) return;

    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Subtle dark clinical radar background
    ctx.fillStyle = '#090f15';
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2 - 4;
    const maxR = Math.min(w, h) * 0.43;
    const maxKm = 22;

    // Range rings (5, 10, 15, 20 km)
    const rings = [5, 10, 15, 20];
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.textAlign = 'left';

    for (const km of rings) {
      const r = (km / maxKm) * maxR;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillText(`${km}km`, cx + 4, cy - r + 11);
    }

    // Crosshairs
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
    ctx.beginPath();
    ctx.moveTo(cx - maxR, cy);
    ctx.lineTo(cx + maxR, cy);
    ctx.moveTo(cx, cy - maxR);
    ctx.lineTo(cx, cy + maxR);
    ctx.stroke();

    // Soft rotating radar sweep wedge
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, maxR, this.sweepAngle - 0.42, this.sweepAngle);
    ctx.closePath();
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, maxR);
    grad.addColorStop(0, 'rgba(20, 184, 166, 0.02)');
    grad.addColorStop(1, 'rgba(20, 184, 166, 0.16)');
    ctx.fillStyle = grad;
    ctx.fill();

    // Leading sweep arm
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(this.sweepAngle) * maxR, cy + Math.sin(this.sweepAngle) * maxR);
    ctx.stroke();
    ctx.restore();

    const polar = (km, deg) => {
      const rad = ((deg - 90) * Math.PI) / 180;
      const dist = (Math.min(km, maxKm) / maxKm) * maxR;
      return { x: cx + Math.cos(rad) * dist, y: cy + Math.sin(rad) * dist };
    };

    // Active blood dispatch transit lines & moving couriers
    const activeDispatches = (state.bloodDispatches || []).filter((d) => d.status === 'en-route');
    for (const dsp of activeDispatches) {
      const start = polar(dsp.startDistanceKm, dsp.bearingDeg);
      const curKm = dsp.startDistanceKm * (1 - dsp.progress);
      const cur = polar(curKm, dsp.bearingDeg);

      ctx.strokeStyle = dsp.priority === 'STAT' ? 'rgba(239, 68, 68, 0.45)' : 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Moving courier dot
      ctx.fillStyle = dsp.priority === 'STAT' ? '#ef4444' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(cur.x, cur.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.fillText(`${dsp.units}U ${dsp.bloodType} · ${dsp.remainingSeconds}s`, cur.x, cur.y - 9);
    }

    // Inbound EMS units (triangles)
    for (const unit of state.fleet || []) {
      if (unit.status !== 'en-route' && unit.status !== 'inbound') continue;
      const pos = polar(unit.distanceKm, unit.bearingDeg);
      ctx.fillStyle = unit.type.includes('Air') ? '#f59e0b' : '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y - 5);
      ctx.lineTo(pos.x - 4.5, pos.y + 4);
      ctx.lineTo(pos.x + 4.5, pos.y + 4);
      ctx.closePath();
      ctx.fill();
      ctx.font = '500 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#cbd5e1';
      ctx.textAlign = 'center';
      ctx.fillText(unit.callsign, pos.x, pos.y + 14);
    }

    // Regional Blood Banks
    this.bankHitAreas = [];
    const compatibleList = state.compatibilityMap?.[this.filterBloodType] || [this.filterBloodType];

    for (const bank of state.bloodBanks || []) {
      const pos = bank.isHub ? { x: cx, y: cy } : polar(bank.distanceKm, bank.bearingDeg);
      const selected = this.selectedBankId === bank.id;
      const matchUnits = compatibleList.reduce((s, t) => s + (bank.inventory[t] || 0), 0);
      const targetUnits = bank.inventory[this.filterBloodType] || 0;

      if (!bank.isHub) {
        this.bankHitAreas.push({ id: bank.id, x: pos.x, y: pos.y });
      }

      if (selected) {
        ctx.strokeStyle = 'rgba(20, 184, 166, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 13, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = bank.isHub
        ? '#14b8a6'
        : targetUnits > 0
          ? '#10b981'
          : matchUnits > 0
            ? '#f59e0b'
            : '#64748b';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, bank.isHub ? 7.5 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090f15';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = '700 10.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#f1f5f9';
      ctx.textAlign = 'center';
      ctx.fillText(bank.code, pos.x, pos.y - 12);

      if (!bank.isHub) {
        ctx.font = '500 9.5px "JetBrains Mono", monospace';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`${targetUnits}U ${this.filterBloodType} · ${bank.distanceKm}km`, pos.x, pos.y + 18);
      } else {
        ctx.font = '500 9.5px "JetBrains Mono", monospace';
        ctx.fillStyle = '#5eead4';
        ctx.fillText('APEX HQ', pos.x, pos.y + 18);
      }
    }
  }
}
