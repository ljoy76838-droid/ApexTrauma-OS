async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new Error((data && data.error) || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getState: () => request('/api/state'),
  admitPatient: (payload) => request('/api/patients', { method: 'POST', body: JSON.stringify(payload) }),
  updatePatient: (id, payload) => request(`/api/patients/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  assignBed: (id, bedId) => request(`/api/patients/${encodeURIComponent(id)}/assign-bed`, { method: 'POST', body: JSON.stringify({ bedId }) }),
  applyIntervention: (id, action) => request(`/api/patients/${encodeURIComponent(id)}/intervention`, { method: 'POST', body: JSON.stringify({ action }) }),
  updateBedStatus: (id, status) => request(`/api/beds/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  dispatchBlood: (payload) => request('/api/blood/dispatch', { method: 'POST', body: JSON.stringify(payload) }),
  restockBank: (payload) => request('/api/blood/restock', { method: 'POST', body: JSON.stringify(payload) }),
  dispatchFleet: (payload) => request('/api/fleet/dispatch', { method: 'POST', body: JSON.stringify(payload) }),
  receiveFleet: (unitId) => request(`/api/fleet/${encodeURIComponent(unitId)}/receive`, { method: 'POST', body: JSON.stringify({}) }),
  updateAlert: (id, action) => request(`/api/alerts/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ action }) }),
  setSimulation: (payload) => request('/api/simulation', { method: 'POST', body: JSON.stringify(payload) }),
  resetDemo: () => request('/api/reset', { method: 'POST', body: JSON.stringify({}) })
};
