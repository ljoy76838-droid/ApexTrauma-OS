import { store } from './engine/runtime.js';

const wrap = (fn) => Promise.resolve().then(fn);

export const api = {
  getState: () => wrap(() => store.getSnapshot()),
  admitPatient: (payload) => wrap(() => ({ ok: true, patient: store.admitPatient(payload) })),
  updatePatient: (id, payload) => wrap(() => ({ ok: true, patient: store.updatePatient(id, payload) })),
  assignBed: (id, bedId) => wrap(() => ({ ok: true, ...store.assignBed(id, bedId) })),
  applyIntervention: (id, action) => wrap(() => ({ ok: true, patient: store.applyIntervention(id, action) })),
  updateBedStatus: (id, status) => wrap(() => ({ ok: true, bed: store.updateBedStatus(id, status) })),
  dispatchBlood: (payload) => wrap(() => ({ ok: true, dispatch: store.dispatchBlood(payload) })),
  restockBank: (payload) => wrap(() => ({ ok: true, bank: store.restockBank(payload.bankId, payload.bloodType, payload.units, payload.actor) })),
  dispatchFleet: (payload) => wrap(() => ({ ok: true, unit: store.dispatchFleetUnit(payload) })),
  receiveFleet: (unitId) => wrap(() => ({ ok: true, ...store.receiveFleetPatient(unitId) })),
  updateAlert: (id, action) => wrap(() => ({ ok: true, alert: store.updateAlert(id, action) })),
  setSimulation: (payload) => wrap(() => ({ ok: true, simulation: store.setSimulation(payload) })),
  resetDemo: () => wrap(() => ({ ok: true, snapshot: store.resetDemoState() }))
};
