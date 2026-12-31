import { api } from './api.js';
import { clinicalAudio } from './audio.js';
import { WaveformManager } from './charts.js';
import { BloodRadarCanvas } from './radar.js';
import { escapeHtml, formatTimeAgo, formatETA, esiBadgeClass, riskBadgeClass } from './utils.js';
import { renderOverview } from './views/overview.js';
import { renderTriage } from './views/triage.js';
import { renderICU } from './views/icu.js';
import { renderBlood } from './views/blood.js';
import { renderFleet } from './views/fleet.js';
import { renderAlerts } from './views/alerts.js';

const viewOrder = ['overview', 'triage', 'icu', 'blood', 'fleet', 'alerts'];

const ctx = {
  state: null,
  activeView: 'overview',
  searchQuery: '',
  triageFilter: 'all',
  icuFilter: 'all',
  alertFilter: 'active',
  selectedBloodType: 'O-',
  selectedBankId: 'BB-NORTH',
  waveFrozen: false,
  openPatientId: null,
  sseStatus: 'connecting',
  clientCount: 1,
  lastCriticalAlertIds: new Set()
};

const waveforms = new WaveformManager();
let radar = null;
let eventSource = null;

// DOM refs
const viewRoot = document.getElementById('view-root');
const overlayRoot = document.getElementById('overlay-root');
const toastRoot = document.getElementById('toast-root');
const liveIndicator = document.getElementById('live-indicator');
const liveLabel = document.getElementById('live-label');
const liveTick = document.getElementById('live-tick');
const mciBanner = document.getElementById('mci-banner');
const simToggleBtn = document.getElementById('btn-sim-toggle');
const simModeSelect = document.getElementById('sim-mode-select');
const metaClients = document.getElementById('meta-clients');
const sidebar = document.getElementById('sidebar');
const sidebarBackdrop = document.getElementById('sidebar-backdrop');
const searchInput = document.getElementById('global-search');

function toast(message, level = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${level}`;
  el.textContent = message;
  toastRoot.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    el.style.transition = 'all 180ms ease';
    setTimeout(() => el.remove(), 200);
  }, 3600);
}

function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('apextrauma-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0a0f14' : '#f4f6f9');
  const icon = document.getElementById('theme-icon');
  if (icon) {
    icon.innerHTML = theme === 'dark'
      ? '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'
      : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
  }
}

function updateLiveStatus() {
  const simRunning = ctx.state?.meta?.simulation?.running ?? true;
  liveIndicator.classList.remove('connected', 'paused', 'offline');
  if (ctx.sseStatus !== 'open') {
    liveIndicator.classList.add('offline');
    liveLabel.textContent = ctx.sseStatus === 'connecting' ? 'SYNCING' : 'OFFLINE';
  } else if (!simRunning) {
    liveIndicator.classList.add('paused');
    liveLabel.textContent = 'PAUSED';
  } else {
    liveIndicator.classList.add('connected');
    liveLabel.textContent = 'LIVE';
  }
  const tick = ctx.state?.meta?.tickCount ?? 0;
  liveTick.textContent = `#${tick}`;
}

function updateChrome() {
  if (!ctx.state) return;
  const s = ctx.state.summary;
  document.getElementById('badge-waiting').textContent = s.waitingPatients;
  document.getElementById('badge-beds').textContent = `${s.occupiedBeds}/${s.totalBeds}`;
  document.getElementById('badge-blood').textContent = s.inboundBlood;
  document.getElementById('badge-fleet').textContent = s.inboundFleet;
  const alertBadge = document.getElementById('badge-alerts');
  alertBadge.textContent = s.activeAlerts;
  alertBadge.className = `nav-badge ${s.activeAlerts > 0 ? 'critical' : ''}`;

  const sim = ctx.state.meta.simulation;
  simToggleBtn.textContent = sim.running ? 'Pause' : 'Resume';
  if (simModeSelect.value !== sim.mode) simModeSelect.value = sim.mode;
  mciBanner.hidden = sim.mode !== 'mci';
  metaClients.textContent = `${ctx.clientCount} client${ctx.clientCount === 1 ? '' : 's'}`;

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === ctx.activeView);
  });

  updateLiveStatus();
}

function destroyRadar() {
  if (radar) {
    radar.destroy();
    radar = null;
  }
}

function mountViewWidgets() {
  // Mount ICU Waveforms
  const waveCanvases = viewRoot.querySelectorAll('canvas[data-wave-key]');
  const activeKeys = new Set();
  waveCanvases.forEach((canvas) => {
    const key = canvas.dataset.waveKey;
    const type = canvas.dataset.waveType;
    const ptId = canvas.dataset.patientId;
    activeKeys.add(key);
    waveforms.register(key, canvas, type, () => ctx.state?.patients?.find((p) => p.id === ptId));
  });
  waveforms.prune(activeKeys);
  waveforms.setFrozen(ctx.waveFrozen);

  // Mount Blood Radar Canvas
  const radarCanvas = document.getElementById('blood-radar-canvas');
  if (radarCanvas) {
    destroyRadar();
    radar = new BloodRadarCanvas(radarCanvas, {
      getState: () => ctx.state,
      onSelectBank: (bankId) => {
        ctx.selectedBankId = bankId;
        const sel = document.getElementById('dsp-bank');
        if (sel) sel.value = bankId;
      }
    });
    radar.setSelection({ bankId: ctx.selectedBankId, bloodType: ctx.selectedBloodType });
  } else {
    destroyRadar();
  }
}

function renderView() {
  if (!ctx.state) return;
  updateChrome();

  // Preserve active input focus if user is filling a dispatch form in blood/fleet view
  const activeEl = document.activeElement;
  const isFormInputFocused = viewRoot.contains(activeEl) && ['INPUT', 'SELECT', 'TEXTAREA'].includes(activeEl.tagName);
  if (isFormInputFocused && (ctx.activeView === 'blood' || ctx.activeView === 'fleet')) {
    return;
  }

  let html = '';
  switch (ctx.activeView) {
    case 'overview': html = renderOverview(ctx.state, ctx); break;
    case 'triage': html = renderTriage(ctx.state, ctx); break;
    case 'icu': html = renderICU(ctx.state, ctx); break;
    case 'blood': html = renderBlood(ctx.state, ctx); break;
    case 'fleet': html = renderFleet(ctx.state, ctx); break;
    case 'alerts': html = renderAlerts(ctx.state, ctx); break;
    default: html = renderOverview(ctx.state, ctx);
  }
  viewRoot.innerHTML = html;
  mountViewWidgets();
}

// Fast in-place DOM updates on every 1s telemetry frame (zero flicker, no canvas reset)
function applyTelemetryFrame(frame) {
  if (!ctx.state || !frame) return;
  ctx.state.meta.tickCount = frame.tickCount;
  ctx.state.meta.simulation = frame.simulation;
  ctx.state.summary = frame.summary;

  // Merge vitals
  const vitalsById = new Map(frame.vitals.map((v) => [v.id, v]));
  for (const p of ctx.state.patients) {
    const patch = vitalsById.get(p.id);
    if (patch) {
      p.vitals = patch.vitals;
      p.rhythm = patch.rhythm;
      p.ventilator = patch.ventilator;
      p.metrics = patch.metrics;
    }
  }

  // Merge active blood dispatch progress
  const dispatchById = new Map(frame.bloodDispatches.map((d) => [d.id, d]));
  for (const d of ctx.state.bloodDispatches) {
    const patch = dispatchById.get(d.id);
    if (patch) {
      d.progress = patch.progress;
      d.remainingSeconds = patch.remainingSeconds;
    }
  }

  // Merge fleet ETAs
  const fleetById = new Map(frame.fleet.map((f) => [f.id, f]));
  for (const u of ctx.state.fleet) {
    const patch = fleetById.get(u.id);
    if (patch) {
      u.status = patch.status;
      u.etaSeconds = patch.etaSeconds;
      u.distanceKm = patch.distanceKm;
      u.bearingDeg = patch.bearingDeg;
    }
  }

  updateChrome();

  // Patch visible KPI values
  const kpiMap = {
    activePatients: frame.summary.activePatients,
    occupancyPct: `${frame.summary.occupancyPct}%`,
    hqBloodUnits: `${frame.summary.hqBloodUnits}U`,
    activeAlerts: frame.summary.activeAlerts
  };
  for (const [k, val] of Object.entries(kpiMap)) {
    const el = document.querySelector(`[data-kpi="${k}"]`);
    if (el) el.textContent = val;
  }

  // Patch visible patient vitals & scores
  for (const item of frame.vitals) {
    const v = item.vitals;
    const m = item.metrics;

    const inlineV = document.querySelectorAll(`[data-live-vitals="${item.id}"]`);
    inlineV.forEach((el) => { el.textContent = `${v.hr} bpm · ${v.sbp}/${v.dbp} · ${v.spo2}%`; });

    const inlineS = document.querySelectorAll(`[data-live-scores="${item.id}"]`);
    inlineS.forEach((el) => {
      el.innerHTML = `<span class="badge ${riskBadgeClass(m.riskLevel)}">SI ${Number(m.shockIndex || 0).toFixed(2)} · N${m.news2 ?? 0}</span>`;
    });

    const hrEl = document.querySelector(`[data-v-hr="${item.id}"]`);
    if (hrEl) hrEl.textContent = v.hr;
    const spEl = document.querySelector(`[data-v-spo2="${item.id}"]`);
    if (spEl) spEl.textContent = v.spo2;
    const bpEl = document.querySelector(`[data-v-bp="${item.id}"]`);
    if (bpEl) bpEl.textContent = `${v.sbp}/${v.dbp}`;
    const rmEl = document.querySelector(`[data-v-rrmap="${item.id}"]`);
    if (rmEl) rmEl.textContent = `${v.rr} / ${m.map ?? 0}`;
    const ventEl = document.querySelector(`[data-icu-vent="${item.id}"]`);
    if (ventEl) ventEl.textContent = `${item.ventilator?.mode || 'Room Air'} · FiO2 ${item.ventilator?.fio2 || 21}% · SI ${Number(m.shockIndex || 0).toFixed(2)}`;
    const riskEl = document.querySelector(`[data-icu-risk="${item.id}"]`);
    if (riskEl) {
      riskEl.className = `badge ${riskBadgeClass(m.riskLevel)}`;
      riskEl.textContent = (m.riskLevel || 'low').toUpperCase();
    }

    // Also patch open patient drawer if viewing this patient
    if (ctx.openPatientId === item.id) {
      const drHr = document.querySelector('[data-drawer-hr]');
      if (drHr) drHr.textContent = `${v.hr}`;
      const drBp = document.querySelector('[data-drawer-bp]');
      if (drBp) drBp.textContent = `${v.sbp}/${v.dbp}`;
      const drSp = document.querySelector('[data-drawer-spo2]');
      if (drSp) drSp.textContent = `${v.spo2}%`;
      const drSi = document.querySelector('[data-drawer-si]');
      if (drSi) drSi.textContent = `${Number(m.shockIndex || 0).toFixed(2)}`;
      const drNews = document.querySelector('[data-drawer-news]');
      if (drNews) drNews.textContent = `${m.news2}`;
      const drMap = document.querySelector('[data-drawer-map]');
      if (drMap) drMap.textContent = `${m.map}`;
      const drRr = document.querySelector('[data-drawer-rr]');
      if (drRr) drRr.textContent = `${v.rr}`;
      const drTemp = document.querySelector('[data-drawer-temp]');
      if (drTemp) drTemp.textContent = `${v.temp}°C`;
    }
  }

  // Patch live blood dispatch progress bars & ETAs
  for (const d of frame.bloodDispatches) {
    document.querySelectorAll(`[data-dispatch-eta="${d.id}"]`).forEach((el) => {
      el.textContent = `${d.sourceBankName} · ETA ${d.remainingSeconds}s`;
    });
    document.querySelectorAll(`[data-dispatch-eta-badge="${d.id}"]`).forEach((el) => {
      el.textContent = `${d.remainingSeconds}s ETA`;
    });
    document.querySelectorAll(`[data-dispatch-bar="${d.id}"]`).forEach((el) => {
      el.style.width = `${Math.round((d.progress || 0) * 100)}%`;
    });
  }

  // Patch live EMS fleet ETAs
  for (const u of frame.fleet) {
    document.querySelectorAll(`[data-fleet-eta="${u.id}"]`).forEach((el) => {
      el.textContent = `${u.status.toUpperCase()} · ${formatETA(u.etaSeconds)} · ${u.distanceKm} km`;
    });
    document.querySelectorAll(`[data-fleet-eta-big="${u.id}"]`).forEach((el) => {
      el.textContent = formatETA(u.etaSeconds);
    });
    document.querySelectorAll(`[data-fleet-dist="${u.id}"]`).forEach((el) => {
      el.textContent = `${u.distanceKm} km out`;
    });
  }
}

function checkNewCriticalAlerts(snapshot) {
  const activeCrit = (snapshot.alerts || []).filter((a) => a.status === 'active' && a.severity === 'critical');
  let newlyTriggered = null;
  for (const a of activeCrit) {
    if (!ctx.lastCriticalAlertIds.has(a.id)) {
      newlyTriggered = a;
    }
  }
  ctx.lastCriticalAlertIds = new Set(activeCrit.map((a) => a.id));
  if (newlyTriggered && ctx.state) {
    clinicalAudio.playCritical();
    toast(`CRITICAL: ${newlyTriggered.title}`, 'crit');
  }
}

function navigate(view) {
  if (!viewOrder.includes(view)) return;
  ctx.activeView = view;
  closeMobileSidebar();
  renderView();
}

function closeMobileSidebar() {
  sidebar.classList.remove('open');
  sidebarBackdrop.classList.remove('open');
}

function closeOverlay() {
  ctx.openPatientId = null;
  overlayRoot.innerHTML = '';
}

function openAdmitModal() {
  ctx.openPatientId = null;
  const openBeds = ctx.state?.beds?.filter((b) => b.status === 'available') || [];
  const bloodTypes = ctx.state?.bloodTypes || ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];

  overlayRoot.innerHTML = `
    <div class="modal-backdrop" data-close-backdrop="true">
      <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="admit-title">
        <div class="modal-header">
          <h2 class="modal-title" id="admit-title">Admit Trauma Patient</h2>
          <button class="btn btn-ghost btn-icon" data-close-overlay="true" type="button" aria-label="Close">✕</button>
        </div>
        <form id="admit-patient-form" class="modal-body">
          <div class="form-grid">
            <div class="form-field full">
              <label class="form-label" for="pt-name">Full Name</label>
              <input class="form-input" id="pt-name" name="name" type="text" placeholder="e.g., Jordan Vance" required />
            </div>
            <div class="form-field">
              <label class="form-label" for="pt-age">Age</label>
              <input class="form-input mono" id="pt-age" name="age" type="number" min="0" max="120" value="36" required />
            </div>
            <div class="form-field">
              <label class="form-label" for="pt-sex">Sex</label>
              <select class="form-select" id="pt-sex" name="sex">
                <option value="M">Male</option>
                <option value="F">Female</option>
                <option value="X">Other / Unknown</option>
              </select>
            </div>
            <div class="form-field">
              <label class="form-label" for="pt-blood">Blood Group</label>
              <select class="form-select" id="pt-blood" name="bloodType">
                ${bloodTypes.map((bt) => `<option value="${bt}">${bt}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label class="form-label" for="pt-esi">ESI Triage Level</label>
              <select class="form-select" id="pt-esi" name="esi">
                <option value="1">ESI-1 · Resuscitation</option>
                <option value="2" selected>ESI-2 · Emergent</option>
                <option value="3">ESI-3 · Urgent</option>
                <option value="4">ESI-4 · Less Urgent</option>
              </select>
            </div>
            <div class="form-field full">
              <label class="form-label" for="pt-bed">Assign Monitored Bay</label>
              <select class="form-select" id="pt-bed" name="bedId">
                <option value="">Place in Triage Waiting Queue</option>
                ${openBeds.map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.id)} — ${escapeHtml(b.unit)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field full">
              <label class="form-label" for="pt-complaint">Chief Complaint</label>
              <input class="form-input" id="pt-complaint" name="chiefComplaint" type="text" placeholder="e.g., Blunt chest trauma, hypotension" required />
            </div>
            <div class="form-field full">
              <label class="form-label" for="pt-mechanism">Mechanism of Injury</label>
              <input class="form-input" id="pt-mechanism" name="mechanism" type="text" placeholder="e.g., High-speed MVC / Fall from 6m" />
            </div>
            <div class="form-field">
              <label class="form-label" for="pt-hr">HR (bpm)</label>
              <input class="form-input mono" id="pt-hr" name="hr" type="number" min="30" max="220" value="112" />
            </div>
            <div class="form-field">
              <label class="form-label" for="pt-spo2">SpO2 (%)</label>
              <input class="form-input mono" id="pt-spo2" name="spo2" type="number" min="50" max="100" value="94" />
            </div>
            <div class="form-field">
              <label class="form-label" for="pt-sbp">Systolic BP</label>
              <input class="form-input mono" id="pt-sbp" name="sbp" type="number" min="45" max="260" value="96" />
            </div>
            <div class="form-field">
              <label class="form-label" for="pt-dbp">Diastolic BP</label>
              <input class="form-input mono" id="pt-dbp" name="dbp" type="number" min="25" max="160" value="62" />
            </div>
            <div class="form-field full">
              <label class="form-label" for="pt-notes">Clinical Notes</label>
              <textarea class="form-textarea" id="pt-notes" name="notes" placeholder="Initial FAST exam, airway status, allergies..."></textarea>
            </div>
          </div>
          <div class="form-error" id="admit-error" hidden></div>
        </form>
        <div class="modal-footer">
          <button class="btn btn-secondary" data-close-overlay="true" type="button">Cancel</button>
          <button class="btn btn-primary" form="admit-patient-form" type="submit">Admit Patient</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('pt-name')?.focus();
}

function openPatientDrawer(patientId) {
  const pt = ctx.state?.patients?.find((p) => p.id === patientId);
  if (!pt) return;
  ctx.openPatientId = patientId;
  const openBeds = ctx.state.beds.filter((b) => b.status === 'available' || b.id === pt.bedId);
  const v = pt.vitals;
  const m = pt.metrics || {};

  overlayRoot.innerHTML = `
    <div class="modal-backdrop drawer-mode" data-close-backdrop="true">
      <div class="drawer-panel" role="dialog" aria-modal="true" aria-labelledby="drawer-pt-title">
        <div class="modal-header">
          <div>
            <div style="display:flex; align-items:center; gap:8px;">
              <h2 class="modal-title" id="drawer-pt-title">${escapeHtml(pt.name)}</h2>
              <span class="badge ${esiBadgeClass(pt.esi)}">ESI-${pt.esi}</span>
            </div>
            <div class="cell-sub mono">${escapeHtml(pt.id)} · ${pt.age}${escapeHtml(pt.sex)} · ${escapeHtml(pt.bloodType)} · ${escapeHtml(pt.bedId || 'QUEUE')}</div>
          </div>
          <button class="btn btn-ghost btn-icon" data-close-overlay="true" type="button" aria-label="Close">✕</button>
        </div>

        <div class="modal-body">
          <div style="margin-bottom:14px;">
            <div style="font-weight:600;">${escapeHtml(pt.chiefComplaint)}</div>
            <div class="cell-sub">${escapeHtml(pt.mechanism)} · Attending: ${escapeHtml(pt.attending)}</div>
          </div>

          <div class="metric-pair-grid" style="margin-bottom:14px;">
            <div class="metric-box"><span>HR</span><span data-drawer-hr style="color:var(--ok);">${v.hr}</span></div>
            <div class="metric-box"><span>BP</span><span data-drawer-bp style="color:var(--crit);">${v.sbp}/${v.dbp}</span></div>
            <div class="metric-box"><span>SpO2</span><span data-drawer-spo2 style="color:var(--info);">${v.spo2}%</span></div>
            <div class="metric-box"><span>MAP</span><span data-drawer-map>${m.map ?? 0}</span></div>
            <div class="metric-box"><span>Shock Idx</span><span data-drawer-si>${Number(m.shockIndex || 0).toFixed(2)}</span></div>
            <div class="metric-box"><span>NEWS2</span><span data-drawer-news>${m.news2 ?? 0}</span></div>
            <div class="metric-box"><span>RR</span><span data-drawer-rr>${v.rr}</span></div>
            <div class="metric-box"><span>Temp</span><span data-drawer-temp>${v.temp}°C</span></div>
          </div>

          ${pt.status !== 'discharged' ? `
            <div style="margin-bottom:14px;">
              <div class="form-label" style="margin-bottom:8px;">Live Bedside Interventions (updates real-time physiology)</div>
              <div class="action-grid">
                <button class="btn btn-secondary btn-sm" data-intervene="fluid_bolus" data-pt-id="${escapeHtml(pt.id)}" type="button">Fluid Bolus 500mL</button>
                <button class="btn btn-danger btn-sm" data-intervene="prbc_transfusion" data-pt-id="${escapeHtml(pt.id)}" type="button">Transfuse 1U PRBC</button>
                <button class="btn btn-warn btn-sm" data-intervene="vasopressor" data-pt-id="${escapeHtml(pt.id)}" type="button">Titrate Vasopressor</button>
                <button class="btn btn-secondary btn-sm" data-intervene="oxygen_boost" data-pt-id="${escapeHtml(pt.id)}" type="button">Escalate FiO2 / PEEP</button>
                <button class="btn btn-primary btn-sm" style="grid-column:1/-1;" data-intervene="stabilize" data-pt-id="${escapeHtml(pt.id)}" type="button">Bedside Stabilization &amp; Analgesia</button>
              </div>
            </div>

            <div class="divider"></div>

            <form id="drawer-update-form" class="form-grid" data-pt-id="${escapeHtml(pt.id)}">
              <div class="form-field">
                <label class="form-label" for="dr-bed">Assigned Bay</label>
                <select class="form-select" id="dr-bed" name="bedId">
                  ${!pt.bedId ? '<option value="" selected>Queue (Unassigned)</option>' : ''}
                  ${openBeds.map((b) => `<option value="${escapeHtml(b.id)}" ${b.id === pt.bedId ? 'selected' : ''}>${escapeHtml(b.id)} (${escapeHtml(b.unit)})</option>`).join('')}
                </select>
              </div>
              <div class="form-field">
                <label class="form-label" for="dr-esi">ESI Level</label>
                <select class="form-select" id="dr-esi" name="esi">
                  ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${n === pt.esi ? 'selected' : ''}>ESI-${n}</option>`).join('')}
                </select>
              </div>
              <div class="form-field full">
                <label class="form-label" for="dr-notes">Clinical Notes</label>
                <textarea class="form-textarea" id="dr-notes" name="notes">${escapeHtml(pt.notes || '')}</textarea>
              </div>
              <div class="form-field full" style="display:flex; flex-direction:row; justify-content:space-between; gap:8px;">
                <button class="btn btn-secondary btn-sm" type="submit">Save Chart Updates</button>
                <button class="btn btn-danger btn-sm" data-discharge-pt="${escapeHtml(pt.id)}" type="button">Discharge Patient</button>
              </div>
            </form>
          ` : `<div class="badge badge-neutral">PATIENT DISCHARGED</div>`}

          <div class="divider"></div>

          <div>
            <div class="form-label" style="margin-bottom:8px;">Intervention History</div>
            ${pt.interventions?.length ? `
              <div class="feed-list" style="border:1px solid var(--border); border-radius:var(--radius-sm);">
                ${pt.interventions.map((i) => `
                  <div class="feed-item" style="padding:8px 12px;">
                    <div class="feed-content">
                      <div class="feed-msg">${escapeHtml(i.label)}</div>
                      <div class="feed-meta">${escapeHtml(i.by)} · ${formatTimeAgo(i.at)}</div>
                    </div>
                  </div>`).join('')}
              </div>`
              : `<div class="cell-sub">No interventions logged yet.</div>`}
          </div>
        </div>
      </div>
    </div>
  `;
}

// ---- Global Event Delegation ----
document.getElementById('sidebar-nav').addEventListener('click', (e) => {
  const btn = e.target.closest('.nav-item');
  if (btn && btn.dataset.view) navigate(btn.dataset.view);
});

document.getElementById('btn-menu-toggle').addEventListener('click', () => {
  sidebar.classList.toggle('open');
  sidebarBackdrop.classList.toggle('open');
});
sidebarBackdrop.addEventListener('click', closeMobileSidebar);

document.getElementById('btn-new-patient').addEventListener('click', openAdmitModal);
document.getElementById('btn-theme-toggle').addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  setTheme(next);
});

document.getElementById('btn-audio-toggle').addEventListener('click', () => {
  const on = clinicalAudio.toggle();
  document.getElementById('audio-icon').innerHTML = on
    ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>'
    : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>';
  toast(on ? 'Clinical alarm audio enabled.' : 'Clinical alarm audio muted.', 'info');
});

simToggleBtn.addEventListener('click', async () => {
  const running = !(ctx.state?.meta?.simulation?.running ?? true);
  try {
    await api.setSimulation({ running });
    toast(running ? 'Live telemetry resumed.' : 'Live telemetry paused.', 'info');
  } catch (err) {
    toast(err.message, 'crit');
  }
});

simModeSelect.addEventListener('change', async (e) => {
  try {
    await api.setSimulation({ mode: e.target.value });
    toast(`Scenario switched to ${e.target.value.toUpperCase()}.`, e.target.value === 'mci' ? 'crit' : 'info');
  } catch (err) {
    toast(err.message, 'crit');
  }
});

document.getElementById('btn-exit-mci').addEventListener('click', async () => {
  try {
    await api.setSimulation({ mode: 'normal' });
    toast('Returned to Normal Flow scenario.', 'ok');
  } catch (err) {
    toast(err.message, 'crit');
  }
});

document.getElementById('btn-reset-demo').addEventListener('click', async () => {
  try {
    await api.resetDemo();
    closeOverlay();
    toast('Demo data restored to baseline state.', 'ok');
  } catch (err) {
    toast(err.message, 'crit');
  }
});

searchInput.addEventListener('input', (e) => {
  ctx.searchQuery = e.target.value.trim();
  renderView();
});

// Delegated clicks inside main view
viewRoot.addEventListener('click', async (e) => {
  const navBtn = e.target.closest('[data-nav]');
  if (navBtn) return navigate(navBtn.dataset.nav);

  const actionBtn = e.target.closest('[data-action]');
  if (actionBtn) {
    const action = actionBtn.dataset.action;
    if (action === 'open-admit') return openAdmitModal();
    if (action === 'export-csv') {
      window.location.href = '/api/export/csv';
      toast('Downloading patient census CSV…', 'ok');
      return;
    }
    if (action === 'toggle-freeze') {
      ctx.waveFrozen = !ctx.waveFrozen;
      waveforms.setFrozen(ctx.waveFrozen);
      renderView();
      return;
    }
  }

  const triageTab = e.target.closest('[data-triage-filter]');
  if (triageTab) {
    ctx.triageFilter = triageTab.dataset.triageFilter;
    return renderView();
  }

  const icuTab = e.target.closest('[data-icu-filter]');
  if (icuTab) {
    ctx.icuFilter = icuTab.dataset.icuFilter;
    return renderView();
  }

  const alertTab = e.target.closest('[data-alert-filter]');
  if (alertTab) {
    ctx.alertFilter = alertTab.dataset.alertFilter;
    return renderView();
  }

  const openPt = e.target.closest('[data-open-patient]');
  if (openPt) return openPatientDrawer(openPt.dataset.openPatient);

  const bedChip = e.target.closest('[data-bed-click]');
  if (bedChip) {
    const bed = ctx.state.beds.find((b) => b.id === bedChip.dataset.bedClick);
    if (bed?.patientId) return openPatientDrawer(bed.patientId);
    if (bed?.status === 'cleaning') {
      try {
        await api.updateBedStatus(bed.id, 'available');
        toast(`${bed.id} marked ready for admission.`, 'ok');
      } catch (err) {
        toast(err.message, 'crit');
      }
    } else {
      openAdmitModal();
      const bedSel = document.getElementById('pt-bed');
      if (bedSel && bed) bedSel.value = bed.id;
    }
    return;
  }

  const bedStatusBtn = e.target.closest('[data-bed-status]');
  if (bedStatusBtn) {
    try {
      await api.updateBedStatus(bedStatusBtn.dataset.bedId, bedStatusBtn.dataset.bedStatus);
      toast(`${bedStatusBtn.dataset.bedId} set to ${bedStatusBtn.dataset.bedStatus}.`, 'ok');
    } catch (err) {
      toast(err.message, 'crit');
    }
    return;
  }

  const bloodSelect = e.target.closest('[data-select-blood]');
  if (bloodSelect) {
    ctx.selectedBloodType = bloodSelect.dataset.selectBlood;
    if (radar) radar.setSelection({ bloodType: ctx.selectedBloodType });
    return renderView();
  }

  const restockBtn = e.target.closest('[data-restock-bank]');
  if (restockBtn) {
    try {
      await api.restockBank({
        bankId: restockBtn.dataset.restockBank,
        bloodType: restockBtn.dataset.restockType,
        units: 4
      });
      toast(`Restocked +4U ${restockBtn.dataset.restockType}.`, 'ok');
    } catch (err) {
      toast(err.message, 'crit');
    }
    return;
  }

  const receiveBtn = e.target.closest('[data-receive-fleet]');
  if (receiveBtn) {
    try {
      const res = await api.receiveFleet(receiveBtn.dataset.receiveFleet);
      toast(`Admitted ${res.patient.id} from ${res.unit.callsign}.`, 'ok');
      openPatientDrawer(res.patient.id);
    } catch (err) {
      toast(err.message, 'crit');
    }
    return;
  }

  const alertBtn = e.target.closest('[data-alert-action]');
  if (alertBtn) {
    try {
      await api.updateAlert(alertBtn.dataset.alertId, alertBtn.dataset.alertAction);
      toast(`Alert ${alertBtn.dataset.alertAction}d.`, 'ok');
    } catch (err) {
      toast(err.message, 'crit');
    }
  }
});

// Quick bay assignment dropdown & dispatch blood bank change
viewRoot.addEventListener('change', async (e) => {
  const assignSel = e.target.closest('[data-quick-assign]');
  if (assignSel && assignSel.value) {
    try {
      await api.assignBed(assignSel.dataset.quickAssign, assignSel.value);
      toast(`Assigned ${assignSel.dataset.quickAssign} → ${assignSel.value}.`, 'ok');
    } catch (err) {
      toast(err.message, 'crit');
    }
    return;
  }

  if (e.target.id === 'dsp-bank') {
    ctx.selectedBankId = e.target.value;
    if (radar) radar.setSelection({ bankId: ctx.selectedBankId });
  }
  if (e.target.id === 'dsp-type') {
    ctx.selectedBloodType = e.target.value;
    if (radar) radar.setSelection({ bloodType: ctx.selectedBloodType });
  }
});

// Inline forms inside view (Blood Dispatch & EMS Dispatch)
viewRoot.addEventListener('submit', async (e) => {
  if (e.target.id === 'blood-dispatch-form') {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await api.dispatchBlood({
        sourceBankId: fd.get('sourceBankId'),
        bloodType: fd.get('bloodType'),
        units: Number(fd.get('units')),
        priority: fd.get('priority'),
        targetBedId: fd.get('targetBedId')
      });
      clinicalAudio.playSoft();
      toast(`Dispatched ${res.dispatch.units}U ${res.dispatch.bloodType} via ${res.dispatch.transport}!`, 'ok');
      e.target.querySelector('[name="units"]')?.blur();
      renderView();
    } catch (err) {
      toast(err.message, 'crit');
    }
    return;
  }

  if (e.target.id === 'fleet-dispatch-form') {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await api.dispatchFleet({
        unitId: fd.get('unitId'),
        origin: fd.get('origin'),
        patientSummary: fd.get('patientSummary'),
        esiEstimate: Number(fd.get('esiEstimate')),
        distanceKm: Number(fd.get('distanceKm'))
      });
      toast(`${res.unit.callsign} dispatched — ETA ${formatETA(res.unit.etaSeconds)}.`, 'ok');
      document.activeElement?.blur();
      renderView();
    } catch (err) {
      toast(err.message, 'crit');
    }
  }
});

// Overlay (Modal & Patient Drawer) events
overlayRoot.addEventListener('click', async (e) => {
  if (e.target.dataset.closeBackdrop || e.target.closest('[data-close-overlay]')) {
    return closeOverlay();
  }

  const interveneBtn = e.target.closest('[data-intervene]');
  if (interveneBtn) {
    try {
      const res = await api.applyIntervention(interveneBtn.dataset.ptId, interveneBtn.dataset.intervene);
      clinicalAudio.playSoft();
      toast(`Intervention applied to ${res.patient.id}.`, 'ok');
      openPatientDrawer(res.patient.id);
    } catch (err) {
      toast(err.message, 'warn');
    }
    return;
  }

  const dischargeBtn = e.target.closest('[data-discharge-pt]');
  if (dischargeBtn) {
    try {
      await api.updatePatient(dischargeBtn.dataset.dischargePt, { status: 'discharged' });
      toast(`Discharged ${dischargeBtn.dataset.dischargePt}. Bay moved to cleaning.`, 'ok');
      closeOverlay();
    } catch (err) {
      toast(err.message, 'crit');
    }
  }
});

overlayRoot.addEventListener('submit', async (e) => {
  if (e.target.id === 'admit-patient-form') {
    e.preventDefault();
    const fd = new FormData(e.target);
    const errBox = document.getElementById('admit-error');
    try {
      const res = await api.admitPatient({
        name: fd.get('name'),
        age: Number(fd.get('age')),
        sex: fd.get('sex'),
        bloodType: fd.get('bloodType'),
        esi: Number(fd.get('esi')),
        bedId: fd.get('bedId') || null,
        chiefComplaint: fd.get('chiefComplaint'),
        mechanism: fd.get('mechanism'),
        notes: fd.get('notes'),
        vitals: {
          hr: Number(fd.get('hr')),
          sbp: Number(fd.get('sbp')),
          dbp: Number(fd.get('dbp')),
          spo2: Number(fd.get('spo2'))
        }
      });
      closeOverlay();
      toast(`Admitted ${res.patient.id} (${res.patient.name}).`, 'ok');
    } catch (err) {
      if (errBox) {
        errBox.textContent = err.message;
        errBox.hidden = false;
      }
    }
    return;
  }

  if (e.target.id === 'drawer-update-form') {
    e.preventDefault();
    const ptId = e.target.dataset.ptId;
    const fd = new FormData(e.target);
    const pt = ctx.state.patients.find((p) => p.id === ptId);
    try {
      const bedId = fd.get('bedId');
      if (bedId && bedId !== pt?.bedId) {
        await api.assignBed(ptId, bedId);
      }
      await api.updatePatient(ptId, {
        esi: Number(fd.get('esi')),
        notes: fd.get('notes')
      });
      toast(`Saved updates for ${ptId}.`, 'ok');
      openPatientDrawer(ptId);
    } catch (err) {
      toast(err.message, 'crit');
    }
  }
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeOverlay();
    closeMobileSidebar();
    return;
  }
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  if (e.key === '/') {
    e.preventDefault();
    searchInput.focus();
  } else if (e.key.toLowerCase() === 'n') {
    e.preventDefault();
    openAdmitModal();
  } else if (['1', '2', '3', '4', '5', '6'].includes(e.key)) {
    navigate(viewOrder[Number(e.key) - 1]);
  }
});

// UTC Clock
function tickClock() {
  const el = document.getElementById('utc-clock');
  if (el) {
    const now = new Date();
    el.textContent = `${now.toISOString().slice(11, 19)} UTC`;
  }
}
tickClock();
setInterval(tickClock, 1000);

// SSE Real-Time Stream with auto-reconnect
function connectSSE() {
  if (eventSource) eventSource.close();
  ctx.sseStatus = 'connecting';
  updateLiveStatus();

  eventSource = new EventSource('/api/stream');

  eventSource.addEventListener('snapshot', (e) => {
    const snapshot = JSON.parse(e.data);
    ctx.state = snapshot;
    ctx.sseStatus = 'open';
    ctx.lastCriticalAlertIds = new Set(
      (snapshot.alerts || []).filter((a) => a.status === 'active' && a.severity === 'critical').map((a) => a.id)
    );
    renderView();
  });

  eventSource.addEventListener('state:sync', (e) => {
    const msg = JSON.parse(e.data);
    if (msg.snapshot) {
      checkNewCriticalAlerts(msg.snapshot);
      ctx.state = msg.snapshot;
      renderView();
      if (ctx.openPatientId) {
        const activeTag = document.activeElement?.tagName;
        if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag)) {
          openPatientDrawer(ctx.openPatientId);
        }
      }
    }
  });

  eventSource.addEventListener('state:reset', (e) => {
    const snapshot = JSON.parse(e.data);
    ctx.state = snapshot;
    ctx.lastCriticalAlertIds = new Set(
      (snapshot.alerts || []).filter((a) => a.status === 'active' && a.severity === 'critical').map((a) => a.id)
    );
    renderView();
  });

  eventSource.addEventListener('telemetry', (e) => {
    const frame = JSON.parse(e.data);
    applyTelemetryFrame(frame);
  });

  eventSource.addEventListener('clients', (e) => {
    const data = JSON.parse(e.data);
    ctx.clientCount = data.count || 1;
    metaClients.textContent = `${ctx.clientCount} client${ctx.clientCount === 1 ? '' : 's'}`;
  });

  eventSource.onopen = () => {
    ctx.sseStatus = 'open';
    updateLiveStatus();
  };

  eventSource.onerror = () => {
    ctx.sseStatus = 'offline';
    updateLiveStatus();
  };
}

// Initialize theme & connect
const savedTheme = localStorage.getItem('apextrauma-theme') || 'dark';
setTheme(savedTheme);
connectSSE();
