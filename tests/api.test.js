'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server');
const { computeShockIndex, computeMAP, computeNEWS2 } = require('../lib/store');

test('clinical scoring helpers calculate accurate Shock Index, MAP, and NEWS2', () => {
  assert.equal(computeShockIndex({ hr: 120, sbp: 80 }), 1.5);
  assert.equal(computeMAP({ sbp: 120, dbp: 60 }), 80);
  const critNews = computeNEWS2({ hr: 134, sbp: 79, spo2: 89, rr: 29, temp: 35.9, gcs: 12 }, true);
  assert.ok(critNews >= 12, `Expected critical NEWS2 >= 12, got ${critNews}`);
  const normalNews = computeNEWS2({ hr: 72, sbp: 118, spo2: 98, rr: 16, temp: 36.8, gcs: 15 }, false);
  assert.equal(normalNews, 0);
});

test('REST API supports full real-time trauma workflows end-to-end', async () => {
  const app = createApp({
    autoStartSimulator: false,
    storeOptions: { persist: false }
  });

  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Health & initial state
    const health = await fetch(`${base}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);

    const initial = await fetch(`${base}/api/state`).then((r) => r.json());
    assert.ok(initial.patients.length >= 6);
    assert.ok(initial.beds.length >= 8);
    assert.ok(initial.bloodBanks.length >= 4);

    // 2. Admit a new trauma patient into an open bed
    const admitRes = await fetch(`${base}/api/patients`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Trauma Patient',
        age: 31,
        sex: 'F',
        bloodType: 'O-',
        esi: 1,
        bedId: 'ICU-05',
        chiefComplaint: 'Suspected tension pneumothorax',
        vitals: { hr: 130, sbp: 82, dbp: 50, spo2: 88 }
      })
    });
    assert.equal(admitRes.status, 201);
    const { patient } = await admitRes.json();
    assert.equal(patient.bedId, 'ICU-05');
    assert.equal(patient.metrics.riskLevel, 'critical');

    // 3. Apply bedside clinical intervention and verify vitals shift
    const intRes = await fetch(`${base}/api/patients/${patient.id}/intervention`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'fluid_bolus' })
    });
    assert.equal(intRes.status, 200);
    const { patient: updatedPt } = await intRes.json();
    assert.ok(updatedPt.vitals.sbp >= patient.vitals.sbp);
    assert.equal(updatedPt.interventions.length, 1);

    // 4. Dispatch blood & verify simulator delivers it on tick
    const hqBefore = app.store.state.bloodBanks.find((b) => b.isHub).inventory['O-'];
    const dspRes = await fetch(`${base}/api/blood/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceBankId: 'BB-WEST',
        bloodType: 'O-',
        units: 2,
        priority: 'STAT',
        targetBedId: 'ICU-05'
      })
    });
    assert.equal(dspRes.status, 201);
    const { dispatch } = await dspRes.json();

    // Advance simulator until delivered
    for (let i = 0; i <= dispatch.totalSeconds + 1; i++) {
      app.simulator.step();
    }
    const hqAfter = app.store.state.bloodBanks.find((b) => b.isHub).inventory['O-'];
    assert.ok(hqAfter >= hqBefore + 2, `Expected HQ O- to increase after delivery (${hqBefore} -> ${hqAfter})`);

    // 5. Acknowledge an alert
    const activeAlert = app.store.state.alerts.find((a) => a.status === 'active');
    assert.ok(activeAlert);
    const ackRes = await fetch(`${base}/api/alerts/${activeAlert.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'acknowledge' })
    });
    assert.equal(ackRes.status, 200);
    const { alert } = await ackRes.json();
    assert.equal(alert.status, 'acknowledged');

    // 6. Verify CSV export
    const csvRes = await fetch(`${base}/api/export/csv`);
    assert.equal(csvRes.status, 200);
    const csv = await csvRes.text();
    assert.ok(csv.includes('Test Trauma Patient'));

    // 7. Verify SSE stream emits initial snapshot
    const sseController = new AbortController();
    const sseRes = await fetch(`${base}/api/stream`, { signal: sseController.signal });
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const chunk = await reader.read();
    const text = new TextDecoder().decode(chunk.value);
    assert.ok(text.includes('event: snapshot'));
    sseController.abort();

    // 8. Verify discharge frees bed into cleaning status
    const disRes = await fetch(`${base}/api/patients/${patient.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'discharged' })
    });
    assert.equal(disRes.status, 200);
    const icu05 = app.store.state.beds.find((b) => b.id === 'ICU-05');
    assert.equal(icu05.status, 'cleaning');
  } finally {
    await app.close();
  }
});
