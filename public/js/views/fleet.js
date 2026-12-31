import { escapeHtml, formatETA } from '../utils.js';

export function renderFleet(state) {
  const standbyUnits = state.fleet.filter((u) => u.status === 'standby');
  const activeUnits = state.fleet.filter((u) => u.status !== 'standby');

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Dispatch &amp; EMS Fleet</h1>
        <p class="page-subtitle">Live ground ambulance and air-med ETAs, structured MIST pre-arrival handoffs, and one-click bay intake</p>
      </div>
      <div class="page-actions">
        <span class="badge badge-info">${activeUnits.length} ACTIVE</span>
        <span class="badge badge-ok">${standbyUnits.length} STANDBY</span>
      </div>
    </div>

    <div class="grid-2">
      <div class="stack">
        ${activeUnits.map((u) => `
          <section class="panel">
            <div class="panel-header">
              <div>
                <div style="display:flex; align-items:center; gap:8px;">
                  <h2 class="panel-title mono">${escapeHtml(u.callsign)}</h2>
                  <span class="badge ${u.status === 'arrived' ? 'badge-ok' : u.esiEstimate === 1 ? 'badge-crit' : 'badge-warn'}">${escapeHtml(u.status.toUpperCase())}</span>
                  <span class="badge badge-neutral">${escapeHtml(u.type)}</span>
                </div>
                <div class="panel-subtitle">${escapeHtml(u.origin)} · Crew: ${escapeHtml(u.crew)}</div>
              </div>
              <div style="text-align:right;">
                <div class="mono" style="font-size:18px; font-weight:700;" data-fleet-eta-big="${escapeHtml(u.id)}">${formatETA(u.etaSeconds)}</div>
                <div class="cell-sub mono" data-fleet-dist="${escapeHtml(u.id)}">${u.distanceKm} km out</div>
              </div>
            </div>
            <div class="panel-body">
              <div style="font-weight:600; font-size:13.5px;">${escapeHtml(u.patientSummary)}</div>
              ${u.mist ? `
                <div class="mist-grid">
                  <div class="mist-item"><div class="mist-key">M · Mechanism</div>${escapeHtml(u.mist.m)}</div>
                  <div class="mist-item"><div class="mist-key">I · Injuries</div>${escapeHtml(u.mist.i)}</div>
                  <div class="mist-item"><div class="mist-key">S · Signs / Vitals</div>${escapeHtml(u.mist.s)}</div>
                  <div class="mist-item"><div class="mist-key">T · Treatment</div>${escapeHtml(u.mist.t)}</div>
                </div>` : ''}
              <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">
                <button class="btn btn-primary btn-sm" data-receive-fleet="${escapeHtml(u.id)}" type="button">Receive &amp; Admit Patient</button>
              </div>
            </div>
          </section>`).join('') || `<div class="panel"><div class="empty-state"><strong>No active inbound units</strong>Dispatch a standby unit on the right to simulate a pre-arrival handoff.</div></div>`}
      </div>

      <div class="stack">
        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">Dispatch Emergency Unit</h2>
          </div>
          <div class="panel-body">
            ${standbyUnits.length ? `
              <form id="fleet-dispatch-form" class="form-grid">
                <div class="form-field full">
                  <label class="form-label" for="ems-unit">Standby Unit</label>
                  <select class="form-select" id="ems-unit" name="unitId">
                    ${standbyUnits.map((u) => `<option value="${escapeHtml(u.id)}">${escapeHtml(u.callsign)} — ${escapeHtml(u.type)} (${escapeHtml(u.origin)})</option>`).join('')}
                  </select>
                </div>
                <div class="form-field full">
                  <label class="form-label" for="ems-origin">Scene Location</label>
                  <input class="form-input" id="ems-origin" name="origin" type="text" placeholder="e.g., Highway 101 Mile 42" required />
                </div>
                <div class="form-field full">
                  <label class="form-label" for="ems-summary">Patient Summary</label>
                  <input class="form-input" id="ems-summary" name="patientSummary" type="text" placeholder="e.g., M 32 — Motorcycle collision, head trauma" required />
                </div>
                <div class="form-field">
                  <label class="form-label" for="ems-esi">Estimated Acuity</label>
                  <select class="form-select" id="ems-esi" name="esiEstimate">
                    <option value="1">Priority 1 (ESI-1)</option>
                    <option value="2">Priority 2 (ESI-2)</option>
                    <option value="3">Priority 3 (ESI-3)</option>
                  </select>
                </div>
                <div class="form-field">
                  <label class="form-label" for="ems-dist">Distance (km)</label>
                  <input class="form-input mono" id="ems-dist" name="distanceKm" type="number" step="0.5" min="1.5" max="20" value="7.5" />
                </div>
                <div class="form-field full" style="margin-top:4px;">
                  <button class="btn btn-primary" type="submit" style="width:100%;">Dispatch Unit &amp; Start ETA</button>
                </div>
              </form>`
              : `<div class="empty-state">All fleet units are currently deployed. Receive an arriving unit to return it to standby.</div>`}
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">Standby Readiness</h2>
          </div>
          <div class="panel-body flush">
            <div class="feed-list">
              ${standbyUnits.map((u) => `
                <div class="feed-item">
                  <span class="status-dot ok" style="margin-top:6px;"></span>
                  <div class="feed-content">
                    <div class="feed-msg"><strong class="mono">${escapeHtml(u.callsign)}</strong> · ${escapeHtml(u.type)}</div>
                    <div class="cell-sub">${escapeHtml(u.origin)} · ${escapeHtml(u.crew)}</div>
                  </div>
                </div>`).join('') || `<div class="empty-state">No standby units available.</div>`}
            </div>
          </div>
        </section>
      </div>
    </div>
  `;
}
