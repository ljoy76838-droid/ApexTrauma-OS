'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { BLOOD_TYPES, COMPATIBILITY_MAP, createSeedState } = require('./seed');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DEFAULT_STATE_FILE = path.join(DATA_DIR, 'state.json');

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function round1(val) {
  return Math.round(val * 10) / 10;
}

function computeShockIndex(vitals) {
  if (!vitals || !vitals.sbp || vitals.sbp <= 0) return 0;
  return Math.round((vitals.hr / vitals.sbp) * 100) / 100;
}

function computeMAP(vitals) {
  if (!vitals) return 0;
  return Math.round((vitals.sbp + 2 * vitals.dbp) / 3);
}

function computeNEWS2(vitals, hasOxygen = false) {
  if (!vitals) return 0;
  let score = 0;

  // Respiration rate
  if (vitals.rr <= 8 || vitals.rr >= 25) score += 3;
  else if (vitals.rr >= 21) score += 2;
  else if (vitals.rr <= 11) score += 1;

  // SpO2 Scale 1
  if (vitals.spo2 <= 91) score += 3;
  else if (vitals.spo2 <= 93) score += 2;
  else if (vitals.spo2 <= 95) score += 1;

  // Supplemental oxygen
  if (hasOxygen) score += 2;

  // Systolic BP
  if (vitals.sbp <= 90 || vitals.sbp >= 220) score += 3;
  else if (vitals.sbp <= 100) score += 2;
  else if (vitals.sbp <= 110) score += 1;

  // Heart Rate
  if (vitals.hr <= 40 || vitals.hr >= 131) score += 3;
  else if (vitals.hr >= 111) score += 2;
  else if (vitals.hr <= 50 || vitals.hr >= 91) score += 1;

  // Consciousness (GCS < 15 => CVPU)
  if ((vitals.gcs ?? 15) < 15) score += 3;

  // Temperature
  if (vitals.temp <= 35.0) score += 3;
  else if (vitals.temp >= 39.1) score += 2;
  else if (vitals.temp <= 36.0 || vitals.temp >= 38.1) score += 1;

  return score;
}

function computeRiskLevel(patient) {
  const si = computeShockIndex(patient.vitals);
  const news2 = computeNEWS2(
    patient.vitals,
    Boolean(patient.ventilator && patient.ventilator.fio2 > 21)
  );
  if (patient.esi === 1 || si >= 1.2 || news2 >= 7 || patient.vitals.spo2 < 90 || patient.vitals.sbp < 85) {
    return 'critical';
  }
  if (patient.esi === 2 || si >= 0.9 || news2 >= 5 || patient.vitals.spo2 < 94) {
    return 'high';
  }
  if (news2 >= 3 || patient.esi === 3) {
    return 'moderate';
  }
  return 'low';
}

function enrichPatient(patient) {
  const hasO2 = Boolean(patient.ventilator && patient.ventilator.fio2 > 21);
  return {
    ...patient,
    metrics: {
      shockIndex: computeShockIndex(patient.vitals),
      map: computeMAP(patient.vitals),
      news2: computeNEWS2(patient.vitals, hasO2),
      riskLevel: computeRiskLevel(patient)
    }
  };
}

class TraumaStore {
  constructor(options = {}) {
    this.stateFile = options.stateFile || DEFAULT_STATE_FILE;
    this.persistEnabled = options.persist !== false;
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : () => {};
    this._saveTimer = null;
    this.state = this._loadState();
  }

  _loadState() {
    if (this.persistEnabled) {
      try {
        if (fs.existsSync(this.stateFile)) {
          const raw = fs.readFileSync(this.stateFile, 'utf8');
          const parsed = JSON.parse(raw);
          if (parsed && parsed.meta && Array.isArray(parsed.patients) && Array.isArray(parsed.beds)) {
            return parsed;
          }
        }
      } catch (err) {
        console.warn('[store] Failed to load persisted state, falling back to seed:', err.message);
      }
    }
    return createSeedState();
  }

  scheduleSave() {
    if (!this.persistEnabled) return;
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.saveNow();
    }, 350);
  }

  saveNow() {
    if (!this.persistEnabled) return;
    try {
      const dir = path.dirname(this.stateFile);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${this.stateFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmp, this.stateFile);
    } catch (err) {
      console.error('[store] Failed to persist state:', err.message);
    }
  }

  touch() {
    this.state.meta.lastUpdated = new Date().toISOString();
    this.scheduleSave();
  }

  nextId(key, prefix) {
    this.state.meta.counters[key] = (this.state.meta.counters[key] || 100) + 1;
    return `${prefix}-${this.state.meta.counters[key]}`;
  }

  logAudit(type, actor, message) {
    const entry = {
      id: this.nextId('audit', 'AUD'),
      type,
      actor: actor || 'System',
      message,
      at: new Date().toISOString()
    };
    this.state.auditLog.unshift(entry);
    if (this.state.auditLog.length > 150) {
      this.state.auditLog.length = 150;
    }
    return entry;
  }

  getSummary() {
    const activePatients = this.state.patients.filter((p) => p.status !== 'discharged');
    const criticalPatients = activePatients.filter((p) => enrichPatient(p).metrics.riskLevel === 'critical');
    const waitingPatients = activePatients.filter((p) => p.status === 'waiting');
    const occupiedBeds = this.state.beds.filter((b) => b.status === 'occupied').length;
    const availableBeds = this.state.beds.filter((b) => b.status === 'available').length;
    const activeAlerts = this.state.alerts.filter((a) => a.status === 'active');
    const criticalAlerts = activeAlerts.filter((a) => a.severity === 'critical');
    const hqBank = this.state.bloodBanks.find((b) => b.isHub);
    const totalRegionalUnits = this.state.bloodBanks.reduce(
      (sum, bank) => sum + Object.values(bank.inventory).reduce((s, n) => s + n, 0),
      0
    );
    const totalHqUnits = hqBank
      ? Object.values(hqBank.inventory).reduce((s, n) => s + n, 0)
      : 0;
    const inboundBlood = this.state.bloodDispatches.filter((d) => d.status === 'en-route').length;
    const inboundFleet = this.state.fleet.filter((f) => f.status === 'en-route' || f.status === 'inbound').length;

    return {
      activePatients: activePatients.length,
      criticalPatients: criticalPatients.length,
      waitingPatients: waitingPatients.length,
      occupiedBeds,
      availableBeds,
      totalBeds: this.state.beds.length,
      occupancyPct: this.state.beds.length ? Math.round((occupiedBeds / this.state.beds.length) * 100) : 0,
      activeAlerts: activeAlerts.length,
      criticalAlerts: criticalAlerts.length,
      hqBloodUnits: totalHqUnits,
      hqONegUnits: hqBank ? hqBank.inventory['O-'] || 0 : 0,
      totalRegionalUnits,
      inboundBlood,
      inboundFleet
    };
  }

  getSnapshot() {
    return {
      meta: this.state.meta,
      summary: this.getSummary(),
      bloodTypes: BLOOD_TYPES,
      compatibilityMap: COMPATIBILITY_MAP,
      beds: this.state.beds,
      patients: this.state.patients.map(enrichPatient),
      bloodBanks: this.state.bloodBanks,
      bloodDispatches: this.state.bloodDispatches,
      fleet: this.state.fleet,
      alerts: this.state.alerts,
      auditLog: this.state.auditLog
    };
  }

  getTelemetryFrame() {
    return {
      timestamp: new Date().toISOString(),
      tickCount: this.state.meta.tickCount,
      simulation: this.state.meta.simulation,
      summary: this.getSummary(),
      vitals: this.state.patients
        .filter((p) => p.status !== 'discharged')
        .map((p) => {
          const enriched = enrichPatient(p);
          return {
            id: p.id,
            bedId: p.bedId,
            vitals: p.vitals,
            rhythm: p.rhythm,
            ventilator: p.ventilator,
            metrics: enriched.metrics
          };
        }),
      bloodDispatches: this.state.bloodDispatches.filter((d) => d.status === 'en-route'),
      fleet: this.state.fleet.map((u) => ({
        id: u.id,
        status: u.status,
        etaSeconds: u.etaSeconds,
        distanceKm: u.distanceKm,
        bearingDeg: u.bearingDeg
      }))
    };
  }

  // ---- Patient Actions ----
  admitPatient(payload) {
    const name = String(payload.name || '').trim();
    const chiefComplaint = String(payload.chiefComplaint || '').trim();
    if (!name) throw new Error('Patient name is required.');
    if (!chiefComplaint) throw new Error('Chief complaint is required.');

    const bloodType = BLOOD_TYPES.includes(payload.bloodType) ? payload.bloodType : 'O+';
    const esi = clamp(parseInt(payload.esi, 10) || 2, 1, 5);
    const age = clamp(parseInt(payload.age, 10) || 35, 0, 120);
    const sex = ['M', 'F', 'X'].includes(payload.sex) ? payload.sex : 'M';

    const vitals = {
      hr: clamp(Math.round(Number(payload.vitals?.hr ?? 96)), 30, 220),
      sbp: clamp(Math.round(Number(payload.vitals?.sbp ?? 118)), 45, 260),
      dbp: clamp(Math.round(Number(payload.vitals?.dbp ?? 74)), 25, 160),
      spo2: clamp(Math.round(Number(payload.vitals?.spo2 ?? 97)), 50, 100),
      rr: clamp(Math.round(Number(payload.vitals?.rr ?? 18)), 6, 48),
      temp: round1(clamp(Number(payload.vitals?.temp ?? 36.8), 30.0, 42.5)),
      gcs: clamp(Math.round(Number(payload.vitals?.gcs ?? 15)), 3, 15),
      etco2: clamp(Math.round(Number(payload.vitals?.etco2 ?? 36)), 15, 70)
    };

    const id = this.nextId('patient', 'PT');
    let assignedBed = null;
    if (payload.bedId) {
      const candidate = this.state.beds.find((b) => b.id === payload.bedId);
      if (candidate && candidate.status !== 'occupied') {
        assignedBed = candidate;
      }
    }

    const patient = {
      id,
      name,
      age,
      sex,
      bloodType,
      esi,
      status: assignedBed ? 'in-bay' : 'waiting',
      bedId: assignedBed ? assignedBed.id : null,
      mechanism: String(payload.mechanism || 'Unspecified trauma').trim(),
      chiefComplaint,
      attending: String(payload.attending || (assignedBed ? 'Dr. R. Menon' : 'Unassigned')).trim(),
      admittedAt: new Date().toISOString(),
      vitals,
      baselines: { ...vitals },
      rhythm: vitals.hr >= 110 ? 'Sinus Tachycardia' : vitals.hr < 55 ? 'Sinus Bradycardia' : 'Normal Sinus',
      ventilator: { mode: esi === 1 ? 'NRB Mask' : 'Room Air', fio2: esi === 1 ? 80 : 21, peep: 0, tv: 0 },
      interventions: [],
      notes: String(payload.notes || '').trim()
    };

    if (assignedBed) {
      assignedBed.status = 'occupied';
      assignedBed.patientId = patient.id;
    }

    this.state.patients.unshift(patient);
    const enriched = enrichPatient(patient);
    const audit = this.logAudit(
      'patient',
      payload.actor || 'Triage Desk',
      `Admitted ${patient.id} (${patient.name}, ESI-${patient.esi}, ${patient.bloodType})${assignedBed ? ` → ${assignedBed.id}` : ' to waiting queue'}.`
    );

    if (enriched.metrics.riskLevel === 'critical') {
      this.createAlert({
        severity: 'critical',
        category: 'Triage',
        title: `Critical Trauma Intake — ${patient.id}${assignedBed ? ` (${assignedBed.id})` : ''}`,
        message: `${patient.name}: ${patient.chiefComplaint}. SI ${enriched.metrics.shockIndex}, NEWS2 ${enriched.metrics.news2}.`,
        entityType: 'patient',
        entityId: patient.id
      }, false);
    }

    this.touch();
    this.onEvent('state:sync', { reason: 'patient:created', patient: enriched, audit });
    return enriched;
  }

  updatePatient(patientId, payload) {
    const patient = this.state.patients.find((p) => p.id === patientId);
    if (!patient) throw new Error('Patient not found.');

    if (payload.esi !== undefined) patient.esi = clamp(parseInt(payload.esi, 10) || patient.esi, 1, 5);
    if (payload.attending !== undefined) patient.attending = String(payload.attending).trim() || patient.attending;
    if (payload.notes !== undefined) patient.notes = String(payload.notes).trim();
    if (payload.status && ['waiting', 'in-bay', 'or', 'discharged'].includes(payload.status)) {
      if (payload.status === 'discharged' && patient.bedId) {
        const oldBed = this.state.beds.find((b) => b.id === patient.bedId);
        if (oldBed) {
          oldBed.status = 'cleaning';
          oldBed.patientId = null;
        }
        patient.bedId = null;
      }
      patient.status = payload.status;
    }

    const enriched = enrichPatient(patient);
    const audit = this.logAudit(
      'patient',
      payload.actor || 'Charge RN',
      `Updated ${patient.id} (${patient.name}): status=${patient.status}, ESI-${patient.esi}.`
    );

    this.touch();
    this.onEvent('state:sync', { reason: 'patient:updated', patient: enriched, audit });
    return enriched;
  }

  assignBed(patientId, bedId, actor = 'Charge RN') {
    const patient = this.state.patients.find((p) => p.id === patientId);
    if (!patient) throw new Error('Patient not found.');
    const targetBed = this.state.beds.find((b) => b.id === bedId);
    if (!targetBed) throw new Error('Target bed not found.');
    if (targetBed.status === 'occupied' && targetBed.patientId !== patientId) {
      throw new Error(`Bed ${bedId} is currently occupied.`);
    }

    if (patient.bedId && patient.bedId !== bedId) {
      const prevBed = this.state.beds.find((b) => b.id === patient.bedId);
      if (prevBed) {
        prevBed.status = 'cleaning';
        prevBed.patientId = null;
      }
    }

    targetBed.status = 'occupied';
    targetBed.patientId = patient.id;
    patient.bedId = targetBed.id;
    patient.status = 'in-bay';
    if (patient.attending === 'Unassigned') {
      patient.attending = 'Dr. R. Menon';
    }

    const audit = this.logAudit(
      'patient',
      actor,
      `Assigned ${patient.id} (${patient.name}) to ${targetBed.id} (${targetBed.unit}).`
    );

    this.touch();
    this.onEvent('state:sync', { reason: 'bed:assigned', patient: enrichPatient(patient), bed: targetBed, audit });
    return { patient: enrichPatient(patient), bed: targetBed };
  }

  updateBedStatus(bedId, status, actor = 'EVS / Charge RN') {
    const bed = this.state.beds.find((b) => b.id === bedId);
    if (!bed) throw new Error('Bed not found.');
    if (!['available', 'cleaning', 'maintenance'].includes(status)) {
      throw new Error('Invalid bed status transition.');
    }
    if (bed.status === 'occupied' && bed.patientId) {
      throw new Error('Discharge or transfer the assigned patient before changing bed status.');
    }
    bed.status = status;
    const audit = this.logAudit('system', actor, `Marked ${bed.id} as ${status}.`);
    this.touch();
    this.onEvent('state:sync', { reason: 'bed:updated', bed, audit });
    return bed;
  }

  applyIntervention(patientId, action, actor = 'ICU Team') {
    const patient = this.state.patients.find((p) => p.id === patientId);
    if (!patient) throw new Error('Patient not found.');

    const b = patient.baselines;
    const v = patient.vitals;
    let label = '';

    switch (action) {
      case 'fluid_bolus':
        label = 'Crystalloid Bolus 500mL IV';
        b.sbp = clamp(b.sbp + 10, 60, 175);
        b.dbp = clamp(b.dbp + 6, 40, 110);
        b.hr = clamp(b.hr - 9, 58, 180);
        break;
      case 'prbc_transfusion': {
        const hq = this.state.bloodBanks.find((bank) => bank.isHub);
        const compatible = COMPATIBILITY_MAP[patient.bloodType] || ['O-'];
        const chosenType = compatible.find((t) => (hq?.inventory[t] || 0) > 0);
        if (!chosenType) {
          throw new Error(`No compatible blood units in Central Vault for ${patient.bloodType}. Dispatch from regional bank.`);
        }
        hq.inventory[chosenType] -= 1;
        label = `Transfused 1U ${chosenType} PRBC`;
        b.sbp = clamp(b.sbp + 15, 65, 170);
        b.dbp = clamp(b.dbp + 8, 45, 108);
        b.hr = clamp(b.hr - 13, 60, 175);
        b.spo2 = clamp(b.spo2 + 2, 70, 100);
        break;
      }
      case 'vasopressor':
        label = 'Norepinephrine Infusion Titrated';
        b.sbp = clamp(b.sbp + 18, 70, 175);
        b.dbp = clamp(b.dbp + 10, 48, 112);
        break;
      case 'oxygen_boost':
        label = 'Ventilator FiO2 / PEEP Escalated';
        patient.ventilator.fio2 = clamp((patient.ventilator.fio2 || 21) + 20, 21, 100);
        patient.ventilator.peep = clamp((patient.ventilator.peep || 0) + 2, 0, 14);
        if (patient.ventilator.mode === 'Room Air' || patient.ventilator.mode === 'Room Air / NC') {
          patient.ventilator.mode = 'HFNC';
        }
        b.spo2 = clamp(b.spo2 + 4, 70, 100);
        b.rr = clamp(b.rr - 3, 12, 36);
        break;
      case 'stabilize':
        label = 'Analgesia / Sedation & Bedside Stabilization';
        b.hr = Math.round(b.hr + (84 - b.hr) * 0.35);
        b.sbp = Math.round(b.sbp + (116 - b.sbp) * 0.35);
        b.dbp = Math.round(b.dbp + (72 - b.dbp) * 0.35);
        b.rr = Math.round(b.rr + (17 - b.rr) * 0.35);
        b.spo2 = Math.min(99, b.spo2 + 2);
        break;
      default:
        throw new Error('Unknown intervention action.');
    }

    // Immediate nudge toward updated baseline
    v.sbp = Math.round((v.sbp + b.sbp) / 2);
    v.dbp = Math.round((v.dbp + b.dbp) / 2);
    v.hr = Math.round((v.hr + b.hr) / 2);
    v.spo2 = Math.round((v.spo2 + b.spo2) / 2);
    v.rr = Math.round((v.rr + b.rr) / 2);
    patient.rhythm = v.hr >= 110 ? 'Sinus Tachycardia' : v.hr < 55 ? 'Sinus Bradycardia' : 'Normal Sinus';

    const intervention = {
      id: `INT-${Date.now().toString(36).slice(-4).toUpperCase()}`,
      label,
      by: actor,
      at: new Date().toISOString()
    };
    patient.interventions.unshift(intervention);
    if (patient.interventions.length > 20) patient.interventions.length = 20;

    const audit = this.logAudit('clinical', actor, `${patient.id} (${patient.bedId || 'Queue'}): ${label}.`);
    this.touch();
    this.onEvent('state:sync', { reason: 'intervention:applied', patient: enrichPatient(patient), audit });
    return enrichPatient(patient);
  }

  // ---- Blood Radar Actions ----
  dispatchBlood(payload) {
    const sourceBank = this.state.bloodBanks.find((b) => b.id === payload.sourceBankId && !b.isHub);
    if (!sourceBank) throw new Error('Select a valid regional donor blood bank.');

    const bloodType = payload.bloodType;
    if (!BLOOD_TYPES.includes(bloodType)) throw new Error('Invalid blood type.');

    const units = clamp(parseInt(payload.units, 10) || 1, 1, 12);
    if ((sourceBank.inventory[bloodType] || 0) < units) {
      throw new Error(`${sourceBank.name} only has ${sourceBank.inventory[bloodType] || 0}U of ${bloodType} available.`);
    }

    const priority = ['STAT', 'Urgent', 'Routine'].includes(payload.priority) ? payload.priority : 'STAT';
    const transport = sourceBank.distanceKm > 12 || priority === 'STAT' ? 'MedDrone' : 'Courier EV';
    const speedFactor = priority === 'STAT' ? 0.58 : priority === 'Urgent' ? 0.85 : 1.15;
    const totalSeconds = Math.max(20, Math.round(sourceBank.etaBaseMin * 6 * speedFactor));

    sourceBank.inventory[bloodType] -= units;

    const dispatch = {
      id: this.nextId('dispatch', 'DSP'),
      sourceBankId: sourceBank.id,
      sourceBankName: sourceBank.name,
      bloodType,
      units,
      priority,
      transport,
      targetBedId: payload.targetBedId || 'BB-HQ',
      patientId: payload.patientId || null,
      status: 'en-route',
      progress: 0.02,
      totalSeconds,
      remainingSeconds: totalSeconds,
      bearingDeg: sourceBank.bearingDeg,
      startDistanceKm: sourceBank.distanceKm,
      dispatchedAt: new Date().toISOString(),
      deliveredAt: null
    };

    this.state.bloodDispatches.unshift(dispatch);
    const audit = this.logAudit(
      'blood',
      payload.actor || 'Blood Bank Desk',
      `Dispatched ${units}U ${bloodType} (${priority}) via ${transport} from ${sourceBank.name} → ${dispatch.targetBedId}.`
    );

    this.touch();
    this.onEvent('state:sync', { reason: 'blood:dispatched', dispatch, audit });
    return dispatch;
  }

  restockBank(bankId, bloodType, units, actor = 'Supply Ops') {
    const bank = this.state.bloodBanks.find((b) => b.id === bankId);
    if (!bank) throw new Error('Blood bank not found.');
    if (!BLOOD_TYPES.includes(bloodType)) throw new Error('Invalid blood type.');
    const qty = clamp(parseInt(units, 10) || 4, 1, 50);
    bank.inventory[bloodType] = (bank.inventory[bloodType] || 0) + qty;
    const audit = this.logAudit('blood', actor, `Restocked +${qty}U ${bloodType} at ${bank.name}.`);
    this.touch();
    this.onEvent('state:sync', { reason: 'blood:restocked', bank, audit });
    return bank;
  }

  // ---- EMS Fleet Actions ----
  dispatchFleetUnit(payload) {
    const origin = String(payload.origin || 'Sector Highway 4').trim();
    const patientSummary = String(payload.patientSummary || 'Unidentified trauma victim').trim();
    const unit = this.state.fleet.find((u) => u.id === payload.unitId) ||
      this.state.fleet.find((u) => u.status === 'standby');

    if (!unit) throw new Error('No standby EMS units available.');

    unit.status = 'en-route';
    unit.origin = origin;
    unit.patientSummary = patientSummary;
    unit.distanceKm = round1(clamp(Number(payload.distanceKm ?? (4 + Math.random() * 10)), 1.5, 22));
    unit.bearingDeg = Math.round(payload.bearingDeg ?? Math.random() * 359);
    unit.etaSeconds = Math.round(unit.distanceKm * (unit.type.includes('Air') ? 24 : 42));
    unit.esiEstimate = clamp(parseInt(payload.esiEstimate, 10) || 1, 1, 3);
    unit.mist = {
      m: payload.mechanism || 'Emergency dispatch',
      i: patientSummary,
      s: payload.signs || 'Initial field assessment pending',
      t: payload.treatment || 'BLS/ALS initiated en route'
    };

    const audit = this.logAudit(
      'fleet',
      payload.actor || 'EMS Dispatch',
      `${unit.callsign} dispatched to ${origin} — ETA ${Math.ceil(unit.etaSeconds / 60)} min (${patientSummary}).`
    );

    this.createAlert({
      severity: unit.esiEstimate === 1 ? 'warning' : 'info',
      category: 'EMS Inbound',
      title: `Inbound Unit ${unit.callsign} — ETA ${Math.ceil(unit.etaSeconds / 60)} min`,
      message: `${patientSummary} from ${origin}.`,
      entityType: 'fleet',
      entityId: unit.id
    }, false);

    this.touch();
    this.onEvent('state:sync', { reason: 'fleet:dispatched', unit, audit });
    return unit;
  }

  receiveFleetPatient(unitId, actor = 'Trauma Bay Lead') {
    const unit = this.state.fleet.find((u) => u.id === unitId);
    if (!unit) throw new Error('EMS unit not found.');
    if (!unit.mist) throw new Error('Unit has no active inbound patient.');

    const openBed = this.state.beds.find((b) => b.status === 'available');
    const summaryParts = unit.patientSummary.split('—');
    const demoName = `Inbound ${unit.callsign}`;
    const patient = this.admitPatient({
      name: demoName,
      age: 40,
      sex: 'M',
      bloodType: 'O-',
      esi: unit.esiEstimate || 1,
      bedId: openBed ? openBed.id : null,
      mechanism: unit.mist.m,
      chiefComplaint: summaryParts[1]?.trim() || unit.patientSummary,
      vitals: unit.esiEstimate === 1
        ? { hr: 122, sbp: 88, dbp: 56, spo2: 92, rr: 24, temp: 36.2, gcs: 12, etco2: 32 }
        : { hr: 96, sbp: 112, dbp: 70, spo2: 96, rr: 19, temp: 36.6, gcs: 14, etco2: 36 },
      notes: `MIST Handoff from ${unit.callsign} (${unit.crew}): ${unit.mist.t}`,
      actor
    });

    unit.status = 'standby';
    unit.etaSeconds = 0;
    unit.distanceKm = 0.4;
    unit.patientSummary = 'Available for dispatch';
    unit.mist = null;
    unit.esiEstimate = null;

    this.touch();
    this.onEvent('state:sync', { reason: 'fleet:arrived', unit, patient });
    return { unit, patient };
  }

  // ---- Alert Actions ----
  createAlert(payload, emit = true) {
    const alert = {
      id: this.nextId('alert', 'ALT'),
      severity: ['critical', 'warning', 'info'].includes(payload.severity) ? payload.severity : 'info',
      category: payload.category || 'System',
      title: payload.title || 'Clinical Notification',
      message: payload.message || '',
      entityType: payload.entityType || 'system',
      entityId: payload.entityId || null,
      status: 'active',
      createdAt: new Date().toISOString(),
      acknowledgedAt: null,
      acknowledgedBy: null,
      resolvedAt: null
    };
    this.state.alerts.unshift(alert);
    if (this.state.alerts.length > 80) this.state.alerts.length = 80;
    if (emit) {
      this.touch();
      this.onEvent('state:sync', { reason: 'alert:created', alert });
    }
    return alert;
  }

  updateAlert(alertId, action, actor = 'Charge RN') {
    const alert = this.state.alerts.find((a) => a.id === alertId);
    if (!alert) throw new Error('Alert not found.');

    if (action === 'acknowledge') {
      alert.status = 'acknowledged';
      alert.acknowledgedAt = new Date().toISOString();
      alert.acknowledgedBy = actor;
    } else if (action === 'resolve') {
      alert.status = 'resolved';
      alert.resolvedAt = new Date().toISOString();
      if (!alert.acknowledgedAt) {
        alert.acknowledgedAt = alert.resolvedAt;
        alert.acknowledgedBy = actor;
      }
    } else if (action === 'escalate') {
      alert.severity = 'critical';
      alert.status = 'active';
      alert.title = alert.title.startsWith('[ESCALATED] ') ? alert.title : `[ESCALATED] ${alert.title}`;
    } else {
      throw new Error('Invalid alert action.');
    }

    const audit = this.logAudit('alert', actor, `${action.toUpperCase()} alert ${alert.id}: ${alert.title}`);
    this.touch();
    this.onEvent('state:sync', { reason: 'alert:updated', alert, audit });
    return alert;
  }

  // ---- Simulation Controls ----
  setSimulation(payload) {
    const sim = this.state.meta.simulation;
    if (typeof payload.running === 'boolean') sim.running = payload.running;
    if (payload.mode && ['normal', 'elevated', 'mci'].includes(payload.mode)) {
      const prevMode = sim.mode;
      sim.mode = payload.mode;
      sim.lastScenarioAt = new Date().toISOString();
      if (payload.mode === 'mci' && prevMode !== 'mci') {
        this.createAlert({
          severity: 'critical',
          category: 'Command',
          title: 'Mass Casualty Incident (MCI) Protocol Activated',
          message: 'All trauma bays on standby. Expect elevated patient acuity & inbound EMS surges.',
          entityType: 'system',
          entityId: 'MCI'
        }, false);
        this.logAudit('system', payload.actor || 'Command Desk', 'Activated Mass Casualty Incident (MCI) simulation mode.');
      } else if (payload.mode !== prevMode) {
        this.logAudit('system', payload.actor || 'Command Desk', `Simulation mode switched to ${payload.mode.toUpperCase()}.`);
      }
    }
    this.touch();
    this.onEvent('state:sync', { reason: 'simulation:updated', simulation: sim });
    return sim;
  }

  resetDemoState() {
    this.state = createSeedState();
    this.saveNow();
    this.onEvent('state:reset', this.getSnapshot());
    return this.getSnapshot();
  }

  exportPatientsCSV() {
    const headers = ['ID', 'Name', 'Age', 'Sex', 'BloodType', 'ESI', 'Status', 'Bed', 'HR', 'SBP', 'DBP', 'SpO2', 'RR', 'Temp', 'GCS', 'ShockIndex', 'NEWS2', 'RiskLevel', 'Attending', 'ChiefComplaint'];
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = this.state.patients.map((raw) => {
      const p = enrichPatient(raw);
      return [
        p.id, p.name, p.age, p.sex, p.bloodType, p.esi, p.status, p.bedId || 'QUEUE',
        p.vitals.hr, p.vitals.sbp, p.vitals.dbp, p.vitals.spo2, p.vitals.rr, p.vitals.temp, p.vitals.gcs,
        p.metrics.shockIndex, p.metrics.news2, p.metrics.riskLevel, p.attending, p.chiefComplaint
      ].map(escape).join(',');
    });
    return [headers.join(','), ...rows].join('\n');
  }
}

module.exports = {
  TraumaStore,
  computeShockIndex,
  computeMAP,
  computeNEWS2,
  computeRiskLevel,
  enrichPatient,
  clamp
};
