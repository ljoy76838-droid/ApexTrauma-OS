import { escapeHtml, formatTimeAgo, formatETA, esiBadgeClass, riskBadgeClass, bedStatusColor } from '../utils.js';

export function renderOverview(state, ctx) {
  const s = state.summary;
  const q = ctx.searchQuery.toLowerCase();

  const activePatients = state.patients
    .filter((p) => p.status !== 'discharged')
    .filter((p) => !q || `${p.id} ${p.name} ${p.bedId || ''} ${p.chiefComplaint} ${p.bloodType}`.toLowerCase().includes(q))
    .sort((a, b) => a.esi - b.esi || (b.metrics?.news2 || 0) - (a.metrics?.news2 || 0));

  const activeAlerts = state.alerts.filter((a) => a.status === 'active').slice(0, 4);
  const enRouteBlood = state.bloodDispatches.filter((d) => d.status === 'en-route');
  const inboundFleet = state.fleet.filter((u) => u.status === 'en-route' || u.status === 'inbound' || u.status === 'arrived');
  const recentAudit = state.auditLog.slice(0, 7);

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Command Center</h1>
        <p class="page-subtitle">${escapeHtml(state.meta.facilityName)} · ${escapeHtml(state.meta.region)} · Live telemetry grid</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary btn-sm" data-nav="icu" type="button">Open ICU Grid</button>
        <button class="btn btn-secondary btn-sm" data-nav="blood" type="button">Blood Radar</button>
        <button class="btn btn-primary btn-sm" data-action="export-csv" type="button">Export Census CSV</button>
      </div>
    </div>

    <section class="kpi-strip" aria-label="Live operational metrics">
      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Active Trauma Census</span>
          <span class="badge ${s.criticalPatients > 0 ? 'badge-crit' : 'badge-ok'}">${s.criticalPatients} CRIT</span>
        </div>
        <div class="kpi-value" data-kpi="activePatients">${s.activePatients}</div>
        <div class="kpi-foot">${s.waitingPatients} waiting in triage queue</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">ICU &amp; Bay Occupancy</span>
          <span class="badge ${s.availableBeds > 1 ? 'badge-ok' : 'badge-warn'}">${s.availableBeds} OPEN</span>
        </div>
        <div class="kpi-value" data-kpi="occupancyPct">${s.occupancyPct}%</div>
        <div class="kpi-foot">${s.occupiedBeds} of ${s.totalBeds} monitored bays occupied</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Central Vault Blood</span>
          <span class="badge ${s.hqONegUnits <= 8 ? 'badge-warn' : 'badge-ok'}">${s.hqONegUnits}U O-</span>
        </div>
        <div class="kpi-value" data-kpi="hqBloodUnits">${s.hqBloodUnits}U</div>
        <div class="kpi-foot">${s.inboundBlood} convoy${s.inboundBlood === 1 ? '' : 's'} en route · ${s.totalRegionalUnits}U regional</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Unacknowledged Alerts</span>
          <span class="badge ${s.criticalAlerts > 0 ? 'badge-crit' : 'badge-neutral'}">${s.criticalAlerts} P1</span>
        </div>
        <div class="kpi-value" data-kpi="activeAlerts">${s.activeAlerts}</div>
        <div class="kpi-foot">${s.inboundFleet} inbound EMS unit${s.inboundFleet === 1 ? '' : 's'}</div>
      </div>
    </section>

    <div class="grid-2">
      <div class="stack">
        <section class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">Priority Trauma Watchlist</h2>
              <div class="panel-subtitle">Sorted by ESI acuity and live NEWS2 score</div>
            </div>
            <button class="btn btn-ghost btn-sm" data-nav="triage" type="button">View all →</button>
          </div>
          <div class="panel-body flush">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Bay</th>
                    <th>ESI</th>
                    <th>Vitals (HR / BP / SpO2)</th>
                    <th>SI / NEWS2</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  ${activePatients.slice(0, 6).map((p) => {
                    const m = p.metrics || {};
                    const v = p.vitals;
                    return `
                      <tr data-pt-row="${escapeHtml(p.id)}">
                        <td>
                          <div class="cell-primary">${escapeHtml(p.name)}</div>
                          <div class="cell-sub mono">${escapeHtml(p.id)} · ${escapeHtml(p.bloodType)} · ${escapeHtml(p.age)}${escapeHtml(p.sex)}</div>
                        </td>
                        <td>
                          ${p.bedId
                            ? `<span class="badge badge-info">${escapeHtml(p.bedId)}</span>`
                            : `<span class="badge badge-neutral">QUEUE</span>`}
                        </td>
                        <td><span class="badge ${esiBadgeClass(p.esi)}">ESI-${p.esi}</span></td>
                        <td class="mono" style="font-size: 12px;" data-live-vitals="${escapeHtml(p.id)}">
                          ${v.hr} bpm · ${v.sbp}/${v.dbp} · ${v.spo2}%
                        </td>
                        <td class="mono" style="font-size: 12px;" data-live-scores="${escapeHtml(p.id)}">
                          <span class="badge ${riskBadgeClass(m.riskLevel)}">SI ${Number(m.shockIndex || 0).toFixed(2)} · N${m.news2 ?? 0}</span>
                        </td>
                        <td>
                          <button class="btn btn-secondary btn-sm" data-open-patient="${escapeHtml(p.id)}" type="button">Manage</button>
                        </td>
                      </tr>`;
                  }).join('') || `<tr><td colspan="6"><div class="empty-state">No matching patients.</div></td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">Bay &amp; ICU Status Matrix</h2>
              <div class="panel-subtitle">Click any bay to inspect assigned patient or toggle turnover</div>
            </div>
            <button class="btn btn-ghost btn-sm" data-nav="icu" type="button">Telemetry Grid →</button>
          </div>
          <div class="panel-body">
            <div class="bed-matrix">
              ${state.beds.map((bed) => {
                const pt = bed.patientId ? state.patients.find((p) => p.id === bed.patientId) : null;
                const dot = bedStatusColor(bed.status, pt);
                return `
                  <button class="bed-chip" type="button" data-bed-click="${escapeHtml(bed.id)}">
                    <span class="bed-chip-id">
                      <span>${escapeHtml(bed.id)}</span>
                      <span class="status-dot ${dot}"></span>
                    </span>
                    <span class="bed-chip-state">${pt ? escapeHtml(pt.name) : escapeHtml(bed.status.toUpperCase())}</span>
                    <span class="cell-sub mono" style="font-size: 10.5px;">${escapeHtml(bed.unit)}</span>
                  </button>`;
              }).join('')}
            </div>
          </div>
        </section>
      </div>

      <div class="stack">
        <section class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">Active Clinical Alerts</h2>
              <div class="panel-subtitle">Requires operator review</div>
            </div>
            <button class="btn btn-ghost btn-sm" data-nav="alerts" type="button">Console →</button>
          </div>
          <div class="panel-body flush">
            ${activeAlerts.length ? `
              <div class="feed-list">
                ${activeAlerts.map((a) => `
                  <div class="feed-item">
                    <span class="status-dot ${a.severity === 'critical' ? 'crit' : 'warn'}" style="margin-top: 6px;"></span>
                    <div class="feed-content">
                      <div class="feed-msg"><strong>${escapeHtml(a.title)}</strong></div>
                      <div class="cell-sub">${escapeHtml(a.message)}</div>
                      <div style="display:flex; align-items:center; justify-content:space-between; margin-top:6px; gap:8px;">
                        <span class="feed-meta">${escapeHtml(a.category)} · ${formatTimeAgo(a.createdAt)}</span>
                        <button class="btn btn-secondary btn-sm" style="height:24px; font-size:11px; padding:0 8px;" data-alert-action="acknowledge" data-alert-id="${escapeHtml(a.id)}" type="button">Ack</button>
                      </div>
                    </div>
                  </div>`).join('')}
              </div>`
              : `<div class="empty-state"><strong>All clear</strong>No unacknowledged alerts.</div>`}
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">Inbound Logistics</h2>
              <div class="panel-subtitle">Live blood convoys &amp; EMS arrivals</div>
            </div>
            <button class="btn btn-ghost btn-sm" data-nav="fleet" type="button">EMS →</button>
          </div>
          <div class="panel-body flush">
            <div class="feed-list">
              ${enRouteBlood.map((d) => `
                <div class="feed-item" data-dispatch-live="${escapeHtml(d.id)}">
                  <span class="status-dot ${d.priority === 'STAT' ? 'crit' : 'info'}" style="margin-top:6px;"></span>
                  <div class="feed-content">
                    <div class="feed-msg"><strong>${d.units}U ${escapeHtml(d.bloodType)}</strong> · ${escapeHtml(d.transport)} → ${escapeHtml(d.targetBedId)}</div>
                    <div class="feed-meta" data-dispatch-eta="${escapeHtml(d.id)}">${escapeHtml(d.sourceBankName)} · ETA ${d.remainingSeconds}s</div>
                    <div class="progress-track" style="margin-top:6px;">
                      <div class="progress-fill ${d.priority === 'STAT' ? 'crit' : 'info'}" data-dispatch-bar="${escapeHtml(d.id)}" style="width: ${Math.round((d.progress || 0) * 100)}%;"></div>
                    </div>
                  </div>
                </div>`).join('')}
              ${inboundFleet.map((u) => `
                <div class="feed-item">
                  <span class="status-dot ${u.status === 'arrived' ? 'ok' : 'warn'}" style="margin-top:6px;"></span>
                  <div class="feed-content">
                    <div class="feed-msg"><strong>${escapeHtml(u.callsign)}</strong> · ${escapeHtml(u.type)}</div>
                    <div class="cell-sub">${escapeHtml(u.patientSummary)}</div>
                    <div class="feed-meta" data-fleet-eta="${escapeHtml(u.id)}">${u.status.toUpperCase()} · ${formatETA(u.etaSeconds)} · ${u.distanceKm} km</div>
                  </div>
                </div>`).join('')}
              ${!enRouteBlood.length && !inboundFleet.length
                ? `<div class="empty-state">No active inbound convoys or EMS units.</div>` : ''}
            </div>
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">Live Event Feed</h2>
          </div>
          <div class="panel-body flush">
            <div class="feed-list">
              ${recentAudit.map((entry) => `
                <div class="feed-item">
                  <div class="feed-content">
                    <div class="feed-msg">${escapeHtml(entry.message)}</div>
                    <div class="feed-meta">${escapeHtml(entry.actor)} · ${formatTimeAgo(entry.at)}</div>
                  </div>
                </div>`).join('')}
            </div>
          </div>
        </section>
      </div>
    </div>
  `;
}
