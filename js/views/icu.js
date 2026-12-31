import { escapeHtml, esiBadgeClass, riskBadgeClass } from '../utils.js';

export function renderICU(state, ctx) {
  const unitFilter = ctx.icuFilter || 'all';
  const q = ctx.searchQuery.toLowerCase();

  let beds = state.beds.filter((b) => {
    if (unitFilter === 'occupied') return b.status === 'occupied';
    if (unitFilter === 'available') return b.status !== 'occupied';
    if (unitFilter === 'critical') {
      const pt = b.patientId ? state.patients.find((p) => p.id === b.patientId) : null;
      return pt && pt.metrics?.riskLevel === 'critical';
    }
    return true;
  });

  if (q) {
    beds = beds.filter((b) => {
      const pt = b.patientId ? state.patients.find((p) => p.id === b.patientId) : null;
      return `${b.id} ${b.unit} ${b.nurse} ${pt ? `${pt.id} ${pt.name} ${pt.chiefComplaint}` : ''}`.toLowerCase().includes(q);
    });
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">ICU Telemetry Grid</h1>
        <p class="page-subtitle">Live 60fps ECG Lead II, SpO2 plethysmograph, and arterial pressure waveforms synced to SSE telemetry</p>
      </div>
      <div class="page-actions">
        <button class="btn ${ctx.waveFrozen ? 'btn-warn' : 'btn-secondary'} btn-sm" data-action="toggle-freeze" type="button">
          ${ctx.waveFrozen ? 'Resume Strips' : 'Freeze Strips'}
        </button>
        <button class="btn btn-primary btn-sm" data-action="open-admit" type="button">+ Admit to Bay</button>
      </div>
    </div>

    <div class="filter-bar">
      <div class="segmented" role="tablist" aria-label="ICU bay filter">
        <button class="seg-btn ${unitFilter === 'all' ? 'active' : ''}" data-icu-filter="all" type="button">All Bays (${state.beds.length})</button>
        <button class="seg-btn ${unitFilter === 'occupied' ? 'active' : ''}" data-icu-filter="occupied" type="button">Monitored (${state.summary.occupiedBeds})</button>
        <button class="seg-btn ${unitFilter === 'critical' ? 'active' : ''}" data-icu-filter="critical" type="button">Critical Only</button>
        <button class="seg-btn ${unitFilter === 'available' ? 'active' : ''}" data-icu-filter="available" type="button">Open / Cleaning</button>
      </div>
      <div class="cell-sub mono">${ctx.waveFrozen ? 'STRIPS FROZEN FOR INSPECTION' : 'SWEEP 25 mm/s · REAL-TIME'}</div>
    </div>

    <section class="grid-icu" aria-label="ICU bedside telemetry monitors">
      ${beds.map((bed) => {
        const pt = bed.patientId ? state.patients.find((p) => p.id === bed.patientId) : null;

        if (!pt) {
          return `
            <article class="icu-tile">
              <div class="icu-tile-head">
                <div>
                  <span class="icu-bed-id">${escapeHtml(bed.id)}</span>
                  <span class="cell-sub" style="margin-left:8px;">${escapeHtml(bed.unit)}</span>
                </div>
                <span class="badge ${bed.status === 'available' ? 'badge-ok' : 'badge-warn'}">${escapeHtml(bed.status.toUpperCase())}</span>
              </div>
              <div class="icu-empty-screen">
                <strong style="color:var(--text-primary);">${bed.status === 'available' ? 'Ready for Trauma Admission' : 'Bay Turnover in Progress'}</strong>
                <span>${escapeHtml(bed.equipment.join(' · '))}</span>
                <span class="mono" style="font-size:11px;">${escapeHtml(bed.nurse)}</span>
              </div>
              <div class="icu-tile-foot">
                <span>${bed.status === 'available' ? 'Standby monitoring' : 'EVS sanitization'}</span>
                ${bed.status === 'cleaning'
                  ? `<button class="btn btn-primary btn-sm" data-bed-status="available" data-bed-id="${escapeHtml(bed.id)}" type="button">Mark Ready</button>`
                  : `<button class="btn btn-secondary btn-sm" data-bed-status="cleaning" data-bed-id="${escapeHtml(bed.id)}" type="button">Mark Cleaning</button>`}
              </div>
            </article>`;
        }

        const v = pt.vitals;
        const m = pt.metrics || {};

        return `
          <article class="icu-tile" data-icu-patient="${escapeHtml(pt.id)}">
            <div class="icu-tile-head">
              <div style="min-width:0;">
                <div style="display:flex; align-items:center; gap:8px;">
                  <span class="icu-bed-id">${escapeHtml(bed.id)}</span>
                  <span class="cell-primary" style="font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(pt.name)}</span>
                </div>
                <div class="cell-sub mono">${escapeHtml(pt.id)} · ${escapeHtml(pt.bloodType)} · ${escapeHtml(pt.rhythm)}</div>
              </div>
              <div style="display:flex; gap:5px; align-items:center;">
                <span class="badge ${esiBadgeClass(pt.esi)}">ESI-${pt.esi}</span>
                <span class="badge ${riskBadgeClass(m.riskLevel)}" data-icu-risk="${escapeHtml(pt.id)}">${escapeHtml((m.riskLevel || 'low').toUpperCase())}</span>
              </div>
            </div>

            <div class="icu-monitor-screen">
              <div class="wave-stack">
                <div class="wave-row">
                  <span class="wave-label" style="color:#22c55e;">II ECG</span>
                  <canvas class="wave-canvas" data-wave-key="${escapeHtml(pt.id)}:ecg" data-wave-type="ecg" data-patient-id="${escapeHtml(pt.id)}"></canvas>
                </div>
                <div class="wave-row">
                  <span class="wave-label" style="color:#38bdf8;">PLETH</span>
                  <canvas class="wave-canvas" data-wave-key="${escapeHtml(pt.id)}:spo2" data-wave-type="spo2" data-patient-id="${escapeHtml(pt.id)}"></canvas>
                </div>
                <div class="wave-row">
                  <span class="wave-label" style="color:#f87171;">ABP</span>
                  <canvas class="wave-canvas" data-wave-key="${escapeHtml(pt.id)}:abp" data-wave-type="abp" data-patient-id="${escapeHtml(pt.id)}"></canvas>
                </div>
              </div>

              <div class="vitals-rail">
                <div class="vital-readout">
                  <span class="vital-key">HR bpm</span>
                  <span class="vital-num ecg" data-v-hr="${escapeHtml(pt.id)}">${v.hr}</span>
                </div>
                <div class="vital-readout">
                  <span class="vital-key">SpO2 %</span>
                  <span class="vital-num spo2" data-v-spo2="${escapeHtml(pt.id)}">${v.spo2}</span>
                </div>
                <div class="vital-readout">
                  <span class="vital-key">BP mmHg</span>
                  <span class="vital-num abp sm" data-v-bp="${escapeHtml(pt.id)}">${v.sbp}/${v.dbp}</span>
                </div>
                <div class="vital-readout">
                  <span class="vital-key">RR / MAP</span>
                  <span class="vital-num sm" style="color:#cbd5e1;" data-v-rrmap="${escapeHtml(pt.id)}">${v.rr} / ${m.map ?? 0}</span>
                </div>
              </div>
            </div>

            <div class="icu-tile-foot">
              <span class="mono" style="font-size:11.5px;" data-icu-vent="${escapeHtml(pt.id)}">${escapeHtml(pt.ventilator?.mode || 'Room Air')} · FiO2 ${pt.ventilator?.fio2 || 21}% · SI ${Number(m.shockIndex || 0).toFixed(2)}</span>
              <button class="btn btn-secondary btn-sm" data-open-patient="${escapeHtml(pt.id)}" type="button">Intervene</button>
            </div>
          </article>`;
      }).join('') || `<div class="empty-state" style="grid-column:1/-1;"><strong>No beds match this filter</strong>Adjust your filter or search query.</div>`}
    </section>
  `;
}
