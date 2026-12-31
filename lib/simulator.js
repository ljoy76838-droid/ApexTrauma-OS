'use strict';

const { clamp } = require('./store');

function jitter(magnitude) {
  return (Math.random() * 2 - 1) * magnitude;
}

class TelemetrySimulator {
  constructor(store, options = {}) {
    this.store = store;
    this.tickMs = options.tickMs || 1000;
    this._timer = null;
    this._lastAlertCheck = {};
  }

  start() {
    if (this._timer) return;
    this._timer = setInterval(() => {
      this.step();
    }, this.tickMs);
  }

  stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  step() {
    const state = this.store.state;
    const sim = state.meta.simulation;
    if (!sim.running) return;

    state.meta.tickCount += 1;
    const now = Date.now();
    const isMCI = sim.mode === 'mci';
    const isElevated = sim.mode === 'elevated';
    const volatility = isMCI ? 2.1 : isElevated ? 1.4 : 1.0;

    let stateMutated = false;

    // 1. Physiological vital drift for active patients
    for (const p of state.patients) {
      if (p.status === 'discharged') continue;
      const b = p.baselines;
      const v = p.vitals;

      const driftPull = 0.24;
      const acuteBias = isMCI && p.esi === 1 ? 0.5 : 0;

      v.hr = Math.round(clamp(v.hr + (b.hr - v.hr) * driftPull + jitter(2.6 * volatility) + acuteBias, 42, 185));
      v.sbp = Math.round(clamp(v.sbp + (b.sbp - v.sbp) * driftPull + jitter(2.4 * volatility) - acuteBias * 0.6, 58, 210));
      v.dbp = Math.round(clamp(v.dbp + (b.dbp - v.dbp) * driftPull + jitter(1.6 * volatility), 34, 128));
      v.spo2 = Math.round(clamp(v.spo2 + (b.spo2 - v.spo2) * 0.3 + jitter(0.8 * volatility) - (isMCI && p.esi === 1 ? 0.12 : 0), 78, 100));
      v.rr = Math.round(clamp(v.rr + (b.rr - v.rr) * 0.3 + jitter(1.1 * volatility), 8, 40));
      v.etco2 = Math.round(clamp(v.etco2 + (b.etco2 - v.etco2) * 0.25 + jitter(0.7), 18, 60));

      // Subtle temperature random walk
      if (state.meta.tickCount % 5 === 0) {
        v.temp = Math.round(clamp(v.temp + (b.temp - v.temp) * 0.2 + jitter(0.08), 34.0, 40.5) * 10) / 10;
      }

      if (v.hr >= 112) p.rhythm = 'Sinus Tachycardia';
      else if (v.hr <= 52) p.rhythm = 'Sinus Bradycardia';
      else p.rhythm = 'Normal Sinus';

      // Auto-alert generation (throttled per patient to 75s)
      const shockIndex = v.sbp > 0 ? v.hr / v.sbp : 0;
      const lastKey = `pt_${p.id}`;
      const lastAt = this._lastAlertCheck[lastKey] || 0;
      const alreadyActive = state.alerts.some(
        (a) => a.entityType === 'patient' && a.entityId === p.id && a.status === 'active'
      );

      if (!alreadyActive && now - lastAt > 75_000) {
        if (v.spo2 <= 88 || v.sbp <= 76 || shockIndex >= 1.55) {
          this._lastAlertCheck[lastKey] = now;
          this.store.createAlert({
            severity: 'critical',
            category: 'Telemetry',
            title: `Critical Deterioration — ${p.id}${p.bedId ? ` (${p.bedId})` : ''}`,
            message: `HR ${v.hr} bpm, BP ${v.sbp}/${v.dbp} mmHg, SpO2 ${v.spo2}%, SI ${shockIndex.toFixed(2)}.`,
            entityType: 'patient',
            entityId: p.id
          }, false);
          stateMutated = true;
        }
      }
    }

    // 2. Blood dispatch courier transit & auto-delivery
    const hqBank = state.bloodBanks.find((bank) => bank.isHub);
    for (const dsp of state.bloodDispatches) {
      if (dsp.status !== 'en-route') continue;
      dsp.remainingSeconds = Math.max(0, dsp.remainingSeconds - 1);
      dsp.progress = Math.min(1, 1 - dsp.remainingSeconds / dsp.totalSeconds);

      if (dsp.remainingSeconds === 0) {
        dsp.status = 'delivered';
        dsp.deliveredAt = new Date().toISOString();
        if (hqBank) {
          hqBank.inventory[dsp.bloodType] = (hqBank.inventory[dsp.bloodType] || 0) + dsp.units;
        }
        this.store.logAudit(
          'blood',
          dsp.transport,
          `Delivered ${dsp.units}U ${dsp.bloodType} (${dsp.id}) to Apex Central Vault for ${dsp.targetBedId}.`
        );
        this.store.createAlert({
          severity: 'info',
          category: 'Blood Bank',
          title: `Blood Delivery Completed — ${dsp.units}U ${dsp.bloodType}`,
          message: `${dsp.transport} arrived from ${dsp.sourceBankName}. Units added to Central Vault.`,
          entityType: 'blood',
          entityId: dsp.id
        }, false);
        stateMutated = true;
      }
    }

    // Keep recent delivered dispatches bounded
    const delivered = state.bloodDispatches.filter((d) => d.status === 'delivered');
    if (delivered.length > 15) {
      const keepIds = new Set(
        state.bloodDispatches
          .filter((d) => d.status === 'en-route')
          .concat(delivered.slice(0, 15))
          .map((d) => d.id)
      );
      state.bloodDispatches = state.bloodDispatches.filter((d) => keepIds.has(d.id));
    }

    // 3. EMS Fleet ETA countdowns
    for (const unit of state.fleet) {
      if ((unit.status === 'en-route' || unit.status === 'inbound') && unit.etaSeconds > 0) {
        unit.etaSeconds = Math.max(0, unit.etaSeconds - 1);
        const speedKmPerSec = unit.type.includes('Air') ? 0.042 : 0.02;
        unit.distanceKm = Math.max(0.2, Math.round((unit.distanceKm - speedKmPerSec) * 10) / 10);
        if (unit.etaSeconds === 0 && unit.status !== 'arrived') {
          unit.status = 'arrived';
          this.store.logAudit('fleet', unit.callsign, `${unit.callsign} arrived at Apex Ambulance Bay with patient.`);
          this.store.createAlert({
            severity: 'warning',
            category: 'EMS Arrival',
            title: `${unit.callsign} Arrived at Bay — Ready for Handoff`,
            message: `${unit.patientSummary}. Open Dispatch & EMS view to admit.`,
            entityType: 'fleet',
            entityId: unit.id
          }, false);
          stateMutated = true;
        }
      }
    }

    // 4. Periodically persist snapshot
    if (state.meta.tickCount % 15 === 0 || stateMutated) {
      this.store.touch();
    }

    // Broadcast live telemetry frame every tick
    this.store.onEvent('telemetry', this.store.getTelemetryFrame());
    if (stateMutated) {
      this.store.onEvent('state:sync', { reason: 'simulator:event' });
    }
  }
}

module.exports = { TelemetrySimulator };
