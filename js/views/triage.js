import { escapeHtml, formatTimeAgo, esiBadgeClass, riskBadgeClass } from '../utils.js';

export function renderTriage(state, ctx) {
  const filter = ctx.triageFilter || 'all';
  const q = ctx.searchQuery.toLowerCase();

  let list = state.patients.filter((p) => {
    if (filter === 'waiting') return p.status === 'waiting';
    if (filter === 'in-bay') return p.status === 'in-bay' || p.status === 'or';
    if (filter === 'esi1') return p.esi === 1 && p.status !== 'discharged';
    if (filter === 'discharged') return p.status === 'discharged';
    return p.status !== 'discharged';
  });

  if (q) {
    list = list.filter((p) => `${p.id} ${p.name} ${p.chiefComplaint} ${p.mechanism} ${p.bloodType} ${p.bedId || ''} ${p.attending}`.toLowerCase().includes(q));
  }

  list.sort((a, b) => a.esi - b.esi || (b.metrics?.news2 || 0) - (a.metrics?.news2 || 0));

  const openBeds = state.beds.filter((b) => b.status === 'available');
  const waitingCount = state.patients.filter((p) => p.status === 'waiting').length;
  const inBayCount = state.patients.filter((p) => p.status === 'in-bay' || p.status === 'or').length;
  const esi1Count = state.patients.filter((p) => p.esi === 1 && p.status !== 'discharged').length;

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Trauma Intake &amp; Triage Board</h1>
        <p class="page-subtitle">Real-time ESI acuity queue, automatic Shock Index &amp; NEWS2 scoring, and bay assignment</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary btn-sm" data-action="export-csv" type="button">Export CSV</button>
        <button class="btn btn-primary btn-sm" data-action="open-admit" type="button">+ Admit Patient</button>
      </div>
    </div>

    <div class="filter-bar">
      <div class="segmented" role="tablist" aria-label="Triage queue filter">
        <button class="seg-btn ${filter === 'all' ? 'active' : ''}" data-triage-filter="all" type="button">Active (${state.summary.activePatients})</button>
        <button class="seg-btn ${filter === 'esi1' ? 'active' : ''}" data-triage-filter="esi1" type="button">ESI-1 Critical (${esi1Count})</button>
        <button class="seg-btn ${filter === 'waiting' ? 'active' : ''}" data-triage-filter="waiting" type="button">Waiting (${waitingCount})</button>
        <button class="seg-btn ${filter === 'in-bay' ? 'active' : ''}" data-triage-filter="in-bay" type="button">In Bay (${inBayCount})</button>
        <button class="seg-btn ${filter === 'discharged' ? 'active' : ''}" data-triage-filter="discharged" type="button">Discharged</button>
      </div>
      <div class="cell-sub mono">${openBeds.length} bed${openBeds.length === 1 ? '' : 's'} available for immediate assignment</div>
    </div>

    <section class="panel">
      <div class="panel-body flush">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Patient / Blood</th>
                <th>ESI</th>
                <th>Presentation &amp; Mechanism</th>
                <th>Location</th>
                <th>Live Vitals</th>
                <th>Scores</th>
                <th>Attending</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${list.map((p) => {
                const v = p.vitals;
                const m = p.metrics || {};
                return `
                  <tr>
                    <td>
                      <div class="cell-primary">${escapeHtml(p.name)}</div>
                      <div class="cell-sub mono">${escapeHtml(p.id)} · ${p.age}${escapeHtml(p.sex)} · <strong>${escapeHtml(p.bloodType)}</strong> · ${formatTimeAgo(p.admittedAt)}</div>
                    </td>
                    <td><span class="badge ${esiBadgeClass(p.esi)}">ESI-${p.esi}</span></td>
                    <td style="max-width: 280px;">
                      <div style="font-weight:500;">${escapeHtml(p.chiefComplaint)}</div>
                      <div class="cell-sub">${escapeHtml(p.mechanism)}</div>
                    </td>
                    <td>
                      ${p.status === 'discharged'
                        ? `<span class="badge badge-neutral">DISCHARGED</span>`
                        : p.bedId
                          ? `<span class="badge badge-info">${escapeHtml(p.bedId)}</span>`
                          : openBeds.length
                            ? `<select class="form-select" style="height:28px; font-size:11.5px; min-width:105px;" data-quick-assign="${escapeHtml(p.id)}" aria-label="Assign bed for ${escapeHtml(p.name)}">
                                <option value="">Assign bay…</option>
                                ${openBeds.map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.id)} (${escapeHtml(b.unit)})</option>`).join('')}
                              </select>`
                            : `<span class="badge badge-warn">NO OPEN BAY</span>`}
                    </td>
                    <td class="mono" style="font-size:12px; white-space:nowrap;" data-live-vitals="${escapeHtml(p.id)}">
                      ${v.hr} bpm · ${v.sbp}/${v.dbp} · ${v.spo2}%
                    </td>
                    <td class="mono" style="font-size:11.5px;" data-live-scores="${escapeHtml(p.id)}">
                      <span class="badge ${riskBadgeClass(m.riskLevel)}">SI ${Number(m.shockIndex || 0).toFixed(2)} · N${m.news2 ?? 0}</span>
                    </td>
                    <td style="font-size:12.5px; color:var(--text-secondary);">${escapeHtml(p.attending)}</td>
                    <td>
                      <button class="btn btn-secondary btn-sm" data-open-patient="${escapeHtml(p.id)}" type="button">Open</button>
                    </td>
                  </tr>`;
              }).join('') || `<tr><td colspan="8"><div class="empty-state"><strong>No patients match this filter</strong>Try switching tabs or clearing your search query.</div></td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  `;
}
