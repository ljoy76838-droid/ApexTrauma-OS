'use strict';

const BLOOD_TYPES = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];

const COMPATIBILITY_MAP = {
  'O-': ['O-'],
  'O+': ['O-', 'O+'],
  'A-': ['O-', 'A-'],
  'A+': ['O-', 'O+', 'A-', 'A+'],
  'B-': ['O-', 'B-'],
  'B+': ['O-', 'O+', 'B-', 'B+'],
  'AB-': ['O-', 'A-', 'B-', 'AB-'],
  'AB+': ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+']
};

function createSeedState() {
  const now = Date.now();
  const minsAgo = (m) => new Date(now - m * 60_000).toISOString();
  const secsAgo = (s) => new Date(now - s * 1_000).toISOString();

  return {
    meta: {
      facilityName: 'Apex Level-I Trauma Center',
      facilityCode: 'ATX-01',
      region: 'Metro Sector North',
      version: '2.0.0',
      startedAt: new Date(now).toISOString(),
      lastUpdated: new Date(now).toISOString(),
      tickCount: 0,
      simulation: {
        running: true,
        mode: 'normal', // normal | elevated | mci
        tickMs: 1000,
        lastScenarioAt: null
      },
      counters: {
        patient: 109,
        alert: 405,
        dispatch: 304,
        fleet: 605,
        audit: 907
      }
    },
    beds: [
      { id: 'ICU-01', label: 'ICU-01', unit: 'Trauma ICU', status: 'occupied', patientId: 'PT-101', equipment: ['Ventilator', 'A-Line', 'CRRT'], nurse: 'RN M. Kapoor' },
      { id: 'ICU-02', label: 'ICU-02', unit: 'Trauma ICU', status: 'occupied', patientId: 'PT-102', equipment: ['Ventilator', 'A-Line', 'ICP'], nurse: 'RN D. Alvarez' },
      { id: 'ICU-03', label: 'ICU-03', unit: 'Trauma ICU', status: 'occupied', patientId: 'PT-103', equipment: ['A-Line', 'Rapid Infuser'], nurse: 'RN S. Lindqvist' },
      { id: 'ICU-04', label: 'ICU-04', unit: 'Trauma ICU', status: 'occupied', patientId: 'PT-104', equipment: ['Ventilator', 'A-Line'], nurse: 'RN T. Okafor' },
      { id: 'BAY-A', label: 'BAY-A', unit: 'Resuscitation', status: 'occupied', patientId: 'PT-105', equipment: ['Rapid Infuser', 'C-Arm', 'Ultrasound'], nurse: 'RN E. Park' },
      { id: 'BAY-B', label: 'BAY-B', unit: 'Resuscitation', status: 'occupied', patientId: 'PT-106', equipment: ['Ventilator', 'Ultrasound'], nurse: 'RN J. Patel' },
      { id: 'ICU-05', label: 'ICU-05', unit: 'Neuro ICU', status: 'available', patientId: null, equipment: ['Ventilator', 'ICP'], nurse: 'RN L. Chen' },
      { id: 'ICU-06', label: 'ICU-06', unit: 'Burn / Stepdown', status: 'available', patientId: null, equipment: ['A-Line', 'Heater'], nurse: 'RN R. Nair' },
      { id: 'BAY-C', label: 'BAY-C', unit: 'Resuscitation', status: 'cleaning', patientId: null, equipment: ['Rapid Infuser', 'Ultrasound'], nurse: 'On Standby' },
      { id: 'OR-02', label: 'OR-02', unit: 'Trauma OR', status: 'available', patientId: null, equipment: ['Cell Saver', 'C-Arm', 'Anesthesia'], nurse: 'OR Team B' }
    ],
    patients: [
      {
        id: 'PT-101',
        name: 'Vikram Deshmukh',
        age: 38,
        sex: 'M',
        bloodType: 'O-',
        esi: 1,
        status: 'in-bay',
        bedId: 'ICU-01',
        mechanism: 'High-speed MVC (unrestrained)',
        chiefComplaint: 'Blunt thoracoabdominal trauma, hemorrhagic shock',
        attending: 'Dr. R. Menon',
        admittedAt: minsAgo(42),
        vitals: { hr: 128, sbp: 84, dbp: 52, spo2: 91, rr: 26, temp: 36.1, gcs: 11, etco2: 31 },
        baselines: { hr: 124, sbp: 88, dbp: 54, spo2: 92, rr: 25, temp: 36.2, gcs: 11, etco2: 31 },
        rhythm: 'Sinus Tachycardia',
        ventilator: { mode: 'AC-VC', fio2: 80, peep: 8, tv: 480 },
        interventions: [
          { id: 'INT-1', label: 'Massive Transfusion Protocol Activated', by: 'Dr. R. Menon', at: minsAgo(36) },
          { id: 'INT-2', label: 'TXA 1g IV Bolus', by: 'RN M. Kapoor', at: minsAgo(28) }
        ],
        notes: 'FAST positive RUQ. 2U O- PRBC hung. Surgical standby notified.'
      },
      {
        id: 'PT-102',
        name: 'Elena Morales',
        age: 29,
        sex: 'F',
        bloodType: 'A+',
        esi: 1,
        status: 'in-bay',
        bedId: 'ICU-02',
        mechanism: 'Fall from height (8m)',
        chiefComplaint: 'Severe TBI, suspected epidural hematoma',
        attending: 'Dr. A. Halvorsen',
        admittedAt: minsAgo(68),
        vitals: { hr: 62, sbp: 158, dbp: 92, spo2: 95, rr: 14, temp: 36.7, gcs: 7, etco2: 34 },
        baselines: { hr: 64, sbp: 154, dbp: 90, spo2: 96, rr: 14, temp: 36.7, gcs: 7, etco2: 34 },
        rhythm: 'Normal Sinus',
        ventilator: { mode: 'PRVC', fio2: 50, peep: 6, tv: 440 },
        interventions: [
          { id: 'INT-3', label: 'RSI Intubation (7.5 ETT)', by: 'Dr. A. Halvorsen', at: minsAgo(60) },
          { id: 'INT-4', label: 'Mannitol 1g/kg IV', by: 'RN D. Alvarez', at: minsAgo(41) }
        ],
        notes: 'ICP monitor reading 21 mmHg. Neurosurgery en route to OR-02.'
      },
      {
        id: 'PT-103',
        name: 'Marcus Bennett',
        age: 54,
        sex: 'M',
        bloodType: 'B+',
        esi: 2,
        status: 'in-bay',
        bedId: 'ICU-03',
        mechanism: 'Industrial crush injury',
        chiefComplaint: 'Open right femur fracture, pelvis stable',
        attending: 'Dr. K. Takahashi',
        admittedAt: minsAgo(115),
        vitals: { hr: 98, sbp: 112, dbp: 68, spo2: 97, rr: 19, temp: 36.9, gcs: 15, etco2: 37 },
        baselines: { hr: 96, sbp: 114, dbp: 70, spo2: 97, rr: 18, temp: 36.9, gcs: 15, etco2: 37 },
        rhythm: 'Normal Sinus',
        ventilator: { mode: 'Room Air / NC', fio2: 28, peep: 0, tv: 0 },
        interventions: [
          { id: 'INT-5', label: 'Pelvic Binder & Traction Splint', by: 'EMS Unit 12', at: minsAgo(124) }
        ],
        notes: 'Distal pulses palpable via Doppler. Ortho washout scheduled.'
      },
      {
        id: 'PT-104',
        name: 'Priya Subramanian',
        age: 43,
        sex: 'F',
        bloodType: 'O+',
        esi: 2,
        status: 'in-bay',
        bedId: 'ICU-04',
        mechanism: 'Structure fire smoke inhalation',
        chiefComplaint: 'Thermal airway edema, 22% TBSA burns',
        attending: 'Dr. S. Haddad',
        admittedAt: minsAgo(84),
        vitals: { hr: 108, sbp: 118, dbp: 74, spo2: 93, rr: 22, temp: 37.4, gcs: 13, etco2: 39 },
        baselines: { hr: 106, sbp: 118, dbp: 74, spo2: 94, rr: 22, temp: 37.3, gcs: 13, etco2: 39 },
        rhythm: 'Sinus Tachycardia',
        ventilator: { mode: 'SIMV', fio2: 65, peep: 10, tv: 450 },
        interventions: [
          { id: 'INT-6', label: 'Parkland LR Resuscitation Initiated', by: 'RN T. Okafor', at: minsAgo(75) }
        ],
        notes: 'Carboxyhemoglobin 14%. High-FiO2 titration active.'
      },
      {
        id: 'PT-105',
        name: 'Daniel Kowalski',
        age: 26,
        sex: 'M',
        bloodType: 'A-',
        esi: 1,
        status: 'in-bay',
        bedId: 'BAY-A',
        mechanism: 'Penetrating left chest wound',
        chiefComplaint: 'Hemopneumothorax, active hypotension',
        attending: 'Dr. R. Menon',
        admittedAt: minsAgo(19),
        vitals: { hr: 134, sbp: 79, dbp: 48, spo2: 89, rr: 29, temp: 35.9, gcs: 12, etco2: 28 },
        baselines: { hr: 131, sbp: 82, dbp: 50, spo2: 90, rr: 28, temp: 36.0, gcs: 12, etco2: 28 },
        rhythm: 'Sinus Tachycardia',
        ventilator: { mode: 'NRB Mask', fio2: 100, peep: 0, tv: 0 },
        interventions: [
          { id: 'INT-7', label: 'Left 32Fr Tube Thoracostomy', by: 'Dr. R. Menon', at: minsAgo(14) }
        ],
        notes: 'Initial chest tube output 750 mL bright red blood. Prepare thoracotomy.'
      },
      {
        id: 'PT-106',
        name: 'Hannah Lindstrom',
        age: 67,
        sex: 'F',
        bloodType: 'AB-',
        esi: 2,
        status: 'in-bay',
        bedId: 'BAY-B',
        mechanism: 'Pedestrian struck',
        chiefComplaint: 'Rib fractures (4–7), splenic laceration Gr II',
        attending: 'Dr. K. Takahashi',
        admittedAt: minsAgo(31),
        vitals: { hr: 102, sbp: 104, dbp: 62, spo2: 94, rr: 23, temp: 36.6, gcs: 14, etco2: 35 },
        baselines: { hr: 100, sbp: 106, dbp: 64, spo2: 94, rr: 22, temp: 36.6, gcs: 14, etco2: 35 },
        rhythm: 'Normal Sinus',
        ventilator: { mode: 'HFNC', fio2: 45, peep: 4, tv: 0 },
        interventions: [
          { id: 'INT-8', label: 'CT Pan-Scan Completed', by: 'Radiology', at: minsAgo(18) }
        ],
        notes: 'Watch hemoglobin q2h. On anticoagulation (apixaban).'
      },
      {
        id: 'PT-107',
        name: 'Arjun Mehta',
        age: 34,
        sex: 'M',
        bloodType: 'O+',
        esi: 3,
        status: 'waiting',
        bedId: null,
        mechanism: 'Motorcycle low-side',
        chiefComplaint: 'Clavicle deformity, abrasions, mild concussion',
        attending: 'Unassigned',
        admittedAt: minsAgo(16),
        vitals: { hr: 88, sbp: 126, dbp: 78, spo2: 98, rr: 16, temp: 36.8, gcs: 15, etco2: 38 },
        baselines: { hr: 88, sbp: 126, dbp: 78, spo2: 98, rr: 16, temp: 36.8, gcs: 15, etco2: 38 },
        rhythm: 'Normal Sinus',
        ventilator: { mode: 'Room Air', fio2: 21, peep: 0, tv: 0 },
        interventions: [],
        notes: 'Helmeted. Pending shoulder X-ray and neuro check.'
      },
      {
        id: 'PT-108',
        name: 'Nadia Benali',
        age: 51,
        sex: 'F',
        bloodType: 'B-',
        esi: 2,
        status: 'waiting',
        bedId: null,
        mechanism: 'Assault / blunt head trauma',
        chiefComplaint: 'Periorbital hematoma, transient LOC, vomiting',
        attending: 'Unassigned',
        admittedAt: minsAgo(9),
        vitals: { hr: 94, sbp: 142, dbp: 86, spo2: 97, rr: 18, temp: 36.9, gcs: 14, etco2: 36 },
        baselines: { hr: 92, sbp: 140, dbp: 84, spo2: 97, rr: 18, temp: 36.9, gcs: 14, etco2: 36 },
        rhythm: 'Normal Sinus',
        ventilator: { mode: 'Room Air', fio2: 21, peep: 0, tv: 0 },
        interventions: [],
        notes: 'CT Head priority ordered. Assign next available monitored bay.'
      }
    ],
    bloodBanks: [
      {
        id: 'BB-HQ',
        name: 'Apex Central Blood Vault',
        code: 'HQ',
        isHub: true,
        distanceKm: 0,
        bearingDeg: 0,
        etaBaseMin: 0,
        phone: 'ext. 4401',
        status: 'online',
        inventory: { 'O-': 7, 'O+': 18, 'A-': 8, 'A+': 22, 'B-': 4, 'B+': 11, 'AB-': 2, 'AB+': 9 }
      },
      {
        id: 'BB-NORTH',
        name: 'Northgate Regional Center',
        code: 'NRG',
        isHub: false,
        distanceKm: 6.4,
        bearingDeg: 32,
        etaBaseMin: 8,
        phone: '+1-555-0142',
        status: 'online',
        inventory: { 'O-': 16, 'O+': 34, 'A-': 14, 'A+': 28, 'B-': 9, 'B+': 19, 'AB-': 6, 'AB+': 12 }
      },
      {
        id: 'BB-EAST',
        name: 'Mercy Metro Transfusion Hub',
        code: 'MRC',
        isHub: false,
        distanceKm: 9.8,
        bearingDeg: 118,
        etaBaseMin: 12,
        phone: '+1-555-0194',
        status: 'online',
        inventory: { 'O-': 12, 'O+': 29, 'A-': 11, 'A+': 25, 'B-': 7, 'B+': 14, 'AB-': 5, 'AB+': 10 }
      },
      {
        id: 'BB-SOUTH',
        name: 'St. Jude Coastal Reserve',
        code: 'SJC',
        isHub: false,
        distanceKm: 14.2,
        bearingDeg: 215,
        etaBaseMin: 17,
        phone: '+1-555-0178',
        status: 'online',
        inventory: { 'O-': 21, 'O+': 42, 'A-': 19, 'A+': 36, 'B-': 12, 'B+': 24, 'AB-': 9, 'AB+': 15 }
      },
      {
        id: 'BB-WEST',
        name: 'RedCross Air Logistics Depot',
        code: 'RCD',
        isHub: false,
        distanceKm: 18.6,
        bearingDeg: 292,
        etaBaseMin: 11,
        phone: '+1-555-0116',
        status: 'online',
        inventory: { 'O-': 28, 'O+': 51, 'A-': 22, 'A+': 40, 'B-': 15, 'B+': 29, 'AB-': 8, 'AB+': 17 }
      }
    ],
    bloodDispatches: [
      {
        id: 'DSP-301',
        sourceBankId: 'BB-NORTH',
        sourceBankName: 'Northgate Regional Center',
        bloodType: 'O-',
        units: 4,
        priority: 'STAT',
        transport: 'Courier EV',
        targetBedId: 'ICU-01',
        patientId: 'PT-101',
        status: 'en-route',
        progress: 0.56,
        totalSeconds: 65,
        remainingSeconds: 29,
        bearingDeg: 32,
        startDistanceKm: 6.4,
        dispatchedAt: secsAgo(36),
        deliveredAt: null
      },
      {
        id: 'DSP-302',
        sourceBankId: 'BB-WEST',
        sourceBankName: 'RedCross Air Logistics Depot',
        bloodType: 'A-',
        units: 2,
        priority: 'STAT',
        transport: 'MedDrone',
        targetBedId: 'BAY-A',
        patientId: 'PT-105',
        status: 'en-route',
        progress: 0.34,
        totalSeconds: 50,
        remainingSeconds: 33,
        bearingDeg: 292,
        startDistanceKm: 18.6,
        dispatchedAt: secsAgo(17),
        deliveredAt: null
      }
    ],
    fleet: [
      {
        id: 'EMS-04',
        callsign: 'MEDIC-04',
        type: 'ALS Ground',
        status: 'en-route',
        origin: 'I-90 Exit 14',
        etaSeconds: 245,
        distanceKm: 4.8,
        bearingDeg: 48,
        patientSummary: 'M 46 — MVC rollover, suspected pelvic fx',
        mist: { m: 'Rollover MVC ~65 km/h', i: 'Unstable pelvis, L humerus deformity', s: 'HR 118, BP 96/60, SpO2 94%', t: 'IV x2, pelvic binder, 500mL NS' },
        esiEstimate: 1,
        crew: 'Paramedic Cole / EMT Rivera'
      },
      {
        id: 'AIR-01',
        callsign: 'LIFEGUARD-1',
        type: 'Air-Med Rotor',
        status: 'inbound',
        origin: 'County Hwy 9',
        etaSeconds: 410,
        distanceKm: 15.2,
        bearingDeg: 310,
        patientSummary: 'F 22 — High-voltage electrocution',
        mist: { m: 'Industrial 13kV arc flash', i: 'Full-thickness R arm, rhythm ectopy', s: 'HR 132, BP 108/64, SpO2 93%', t: 'Airway secured, LR bolus running' },
        esiEstimate: 1,
        crew: 'Flight MD Lin / RN Brooks'
      },
      {
        id: 'EMS-11',
        callsign: 'MEDIC-11',
        type: 'ALS Ground',
        status: 'on-scene',
        origin: 'Harbor Pier 7',
        etaSeconds: 720,
        distanceKm: 11.4,
        bearingDeg: 182,
        patientSummary: 'M 61 — Near-drowning, hypothermia',
        mist: { m: 'Cold water immersion (~8 min)', i: 'Hypothermia 33.4°C, mild pulmonary edema', s: 'HR 58, BP 102/66, SpO2 90%', t: 'BVM O2, active warming blankets' },
        esiEstimate: 2,
        crew: 'Paramedic Singh / EMT Gomez'
      },
      {
        id: 'EMS-07',
        callsign: 'MEDIC-07',
        type: 'BLS Ground',
        status: 'standby',
        origin: 'Station 3',
        etaSeconds: 0,
        distanceKm: 3.1,
        bearingDeg: 132,
        patientSummary: 'Available for dispatch',
        mist: null,
        esiEstimate: null,
        crew: 'EMT Novak / EMT Sato'
      },
      {
        id: 'EMS-19',
        callsign: 'MEDIC-19',
        type: 'CCT Unit',
        status: 'standby',
        origin: 'Apex Ambulance Bay',
        etaSeconds: 0,
        distanceKm: 0.4,
        bearingDeg: 245,
        patientSummary: 'Available for interfacility transfer',
        mist: null,
        esiEstimate: null,
        crew: 'RN Patel / Paramedic Grant'
      }
    ],
    alerts: [
      {
        id: 'ALT-401',
        severity: 'critical',
        category: 'Telemetry',
        title: 'Hemorrhagic Shock Threshold — PT-105 (BAY-A)',
        message: 'Shock Index 1.70 (HR 134, SBP 79 mmHg). Immediate blood resuscitation recommended.',
        entityType: 'patient',
        entityId: 'PT-105',
        status: 'active',
        createdAt: minsAgo(6),
        acknowledgedAt: null,
        acknowledgedBy: null,
        resolvedAt: null
      },
      {
        id: 'ALT-402',
        severity: 'critical',
        category: 'Telemetry',
        title: 'Hypotension & SpO2 Drop — PT-101 (ICU-01)',
        message: 'BP 84/52 mmHg, SpO2 91%. Massive Transfusion Protocol running; 4U O- inbound.',
        entityType: 'patient',
        entityId: 'PT-101',
        status: 'active',
        createdAt: minsAgo(11),
        acknowledgedAt: null,
        acknowledgedBy: null,
        resolvedAt: null
      },
      {
        id: 'ALT-403',
        severity: 'warning',
        category: 'Blood Bank',
        title: 'Low Universal Donor Reserve (O- & AB-)',
        message: 'Central vault down to 7U O- and 2U AB-. Replenishment convoy DSP-301 en route.',
        entityType: 'blood',
        entityId: 'BB-HQ',
        status: 'active',
        createdAt: minsAgo(14),
        acknowledgedAt: null,
        acknowledgedBy: null,
        resolvedAt: null
      },
      {
        id: 'ALT-404',
        severity: 'warning',
        category: 'EMS Inbound',
        title: 'Priority-1 Pre-Arrival — MEDIC-04 (ETA ~4 min)',
        message: 'Rollover MVC with suspected unstable pelvis. Prepare BAY-C or reassign team.',
        entityType: 'fleet',
        entityId: 'EMS-04',
        status: 'acknowledged',
        createdAt: minsAgo(8),
        acknowledgedAt: minsAgo(5),
        acknowledgedBy: 'Charge RN',
        resolvedAt: null
      }
    ],
    auditLog: [
      { id: 'AUD-901', type: 'system', actor: 'ApexTrauma Core', message: 'Real-time SSE telemetry engine initialized (1000ms tick).', at: minsAgo(45) },
      { id: 'AUD-902', type: 'patient', actor: 'Dr. R. Menon', message: 'PT-101 admitted to ICU-01 under Massive Transfusion Protocol.', at: minsAgo(42) },
      { id: 'AUD-903', type: 'patient', actor: 'Dr. R. Menon', message: 'PT-105 admitted to BAY-A — Left tube thoracostomy performed.', at: minsAgo(19) },
      { id: 'AUD-904', type: 'blood', actor: 'Blood Bank Desk', message: 'Dispatched 4U O- (STAT) from Northgate Regional Center to ICU-01.', at: secsAgo(36) },
      { id: 'AUD-905', type: 'blood', actor: 'Blood Bank Desk', message: 'Dispatched 2U A- (STAT) via MedDrone from RedCross Air Logistics to BAY-A.', at: secsAgo(17) },
      { id: 'AUD-906', type: 'alert', actor: 'Telemetry Watch', message: 'Triggered CRITICAL alert ALT-401 for PT-105 (Shock Index 1.70).', at: minsAgo(6) }
    ]
  };
}

module.exports = {
  BLOOD_TYPES,
  COMPATIBILITY_MAP,
  createSeedState
};
