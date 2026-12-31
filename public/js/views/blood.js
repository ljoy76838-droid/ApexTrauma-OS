import { escapeHtml, totalInventory } from '../utils.js';

export function renderBlood(state, ctx) {
  const bloodTypes = state.bloodTypes || ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
  const selectedType = ctx.selectedBloodType || 'O-';
  const compatibleDonors = state.compatibilityMap?.[selectedType] || [selectedType];
  const regionalBanks = state.bloodBanks.filter((b) => !b.isHub);
  const selectedBankId = ctx.selectedBankId || regionalBanks[0]?.id;
  const hqBank = state.bloodBanks.find((b) => b.isHub);

  const activeDispatches = state.bloodDispatches.filter((d) => d.status === 'en-route');
  const recentDelivered = state.bloodDispatches.filter((d) => d.status === 'delivered').slice(0, 5);
  const occupiedBeds = state.beds.filter((b) => b.status === 'occupied');

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Blood Radar &amp; Supply Chain</h1>
        <p class="page-subtitle">Geospatial regional bank tracking, ABO/Rh compatibility solver, and live emergency dispatch</p>
      </div>
      <div class="page-actions">
        <span class="badge badge-info">${activeDispatches.length} ACTIVE CONVOY${activeDispatches.length === 1 ? '' : 'S'}</span>
        <span class="badge badge-ok">${state.summary.totalRegionalUnits}U REGIONAL POOL</span>
      </div>
    </div>

    <div class="grid-radar">
      <section class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Live Regional Blood Radar</h2>
            <div class="panel-subtitle">Click any regional bank node to pre-select it for dispatch</div>
          </div>
          <span class="badge badge-accent">Filter: ${escapeHtml(selectedType)}</span>
        </div>
        <div class="radar-stage">
          <canvas class="radar-canvas" id="blood-radar-canvas" aria-label="Interactive regional blood bank radar map"></canvas>
          <div class="radar-legend">
            <span><i class="status-dot" style="background:#14b8a6;"></i> Apex HQ</span>
            <span><i class="status-dot" style="background:#10b981;"></i> Has ${escapeHtml(selectedType)}</span>
            <span><i class="status-dot" style="background:#f59e0b;"></i> Compatible Only</span>
            <span><i class="status-dot" style="background:#ef4444;"></i> STAT Drone</span>
            <span><i class="status-dot" style="background:#38bdf8;"></i> EMS</span>
          </div>
        </div>
      </section>

      <div class="stack">
        <section class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">ABO / Rh Compatibility &amp; Vault</h2>
              <div class="panel-subtitle">Select patient blood group to highlight compatible donors</div>
            </div>
          </div>
          <div class="panel-body">
            <div class="blood-grid">
              ${bloodTypes.map((bt) => {
                const qty = hqBank?.inventory[bt] ?? 0;
                const isSelected = bt === selectedType;
                const isCompat = compatibleDonors.includes(bt) && !isSelected;
                return `
                  <button class="blood-pill ${isSelected ? 'selected' : ''} ${isCompat ? 'compatible' : ''}" data-select-blood="${escapeHtml(bt)}" type="button">
                    <span class="blood-pill-type">${escapeHtml(bt)}</span>
                    <span class="blood-pill-qty">${qty}U HQ</span>
                  </button>`;
              }).join('')}
            </div>
            <div class="cell-sub" style="margin-top:10px;">
              Patient <strong>${escapeHtml(selectedType)}</strong> can receive:
              <span class="mono" style="color:var(--ok);">${compatibleDonors.map(escapeHtml).join(', ')}</span>
            </div>
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">Emergency Blood Dispatch</h2>
          </div>
          <div class="panel-body">
            <form id="blood-dispatch-form" class="form-grid">
              <div class="form-field full">
                <label class="form-label" for="dsp-bank">Source Regional Bank</label>
                <select class="form-select" id="dsp-bank" name="sourceBankId" required>
                  ${regionalBanks.map((bank) => {
                    const qty = bank.inventory[selectedType] || 0;
                    return `<option value="${escapeHtml(bank.id)}" ${bank.id === selectedBankId ? 'selected' : ''}>${escapeHtml(bank.name)} (${bank.distanceKm} km · ${qty}U ${escapeHtml(selectedType)})</option>`;
                  }).join('')}
                </select>
              </div>
              <div class="form-field">
                <label class="form-label" for="dsp-type">Blood Group</label>
                <select class="form-select" id="dsp-type" name="bloodType">
                  ${bloodTypes.map((bt) => `<option value="${escapeHtml(bt)}" ${bt === selectedType ? 'selected' : ''}>${escapeHtml(bt)}</option>`).join('')}
                </select>
              </div>
              <div class="form-field">
                <label class="form-label" for="dsp-units">Units (PRBC)</label>
                <input class="form-input mono" id="dsp-units" name="units" type="number" min="1" max="12" value="2" required />
              </div>
              <div class="form-field">
                <label class="form-label" for="dsp-priority">Priority</label>
                <select class="form-select" id="dsp-priority" name="priority">
                  <option value="STAT">STAT (MedDrone)</option>
                  <option value="Urgent">Urgent</option>
                  <option value="Routine">Routine</option>
                </select>
              </div>
              <div class="form-field">
                <label class="form-label" for="dsp-target">Destination Bay</label>
                <select class="form-select" id="dsp-target" name="targetBedId">
                  <option value="BB-HQ">Central Blood Vault</option>
                  ${occupiedBeds.map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.id)} (${escapeHtml(b.patientId)})</option>`).join('')}
                </select>
              </div>
              <div class="form-field full" style="margin-top:4px;">
                <button class="btn btn-primary" type="submit" style="width:100%;">Launch Live Blood Dispatch</button>
              </div>
            </form>
          </div>
        </section>
      </div>
    </div>

    <div class="grid-2-even" style="margin-top:16px;">
      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Active &amp; Recent Convoys</h2>
        </div>
        <div class="panel-body flush">
          <div class="feed-list">
            ${activeDispatches.map((d) => `
              <div class="feed-item">
                <span class="status-dot ${d.priority === 'STAT' ? 'crit' : 'info'}" style="margin-top:6px;"></span>
                <div class="feed-content">
                  <div style="display:flex; justify-content:space-between; gap:8px;">
                    <div class="feed-msg"><strong>${escapeHtml(d.id)}</strong> · ${d.units}U ${escapeHtml(d.bloodType)} (${escapeHtml(d.priority)})</div>
                    <span class="badge badge-info" data-dispatch-eta-badge="${escapeHtml(d.id)}">${d.remainingSeconds}s ETA</span>
                  </div>
                  <div class="cell-sub">${escapeHtml(d.sourceBankName)} → ${escapeHtml(d.targetBedId)} via ${escapeHtml(d.transport)}</div>
                  <div class="progress-track" style="margin-top:7px;">
                    <div class="progress-fill ${d.priority === 'STAT' ? 'crit' : 'info'}" data-dispatch-bar="${escapeHtml(d.id)}" style="width:${Math.round((d.progress || 0) * 100)}%;"></div>
                  </div>
                </div>
              </div>`).join('')}
            ${recentDelivered.map((d) => `
              <div class="feed-item">
                <span class="status-dot ok" style="margin-top:6px;"></span>
                <div class="feed-content">
                  <div class="feed-msg"><strong>${escapeHtml(d.id)}</strong> · ${d.units}U ${escapeHtml(d.bloodType)} Delivered</div>
                  <div class="feed-meta">${escapeHtml(d.sourceBankName)} → Central Vault</div>
                </div>
              </div>`).join('')}
            ${!activeDispatches.length && !recentDelivered.length ? `<div class="empty-state">No blood convoys recorded yet.</div>` : ''}
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Regional Bank Inventory Matrix</h2>
        </div>
        <div class="panel-body flush">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Facility</th>
                  <th>O-</th>
                  <th>O+</th>
                  <th>A-</th>
                  <th>B-</th>
                  <th>AB-</th>
                  <th>Total</th>
                  <th>Restock</th>
                </tr>
              </thead>
              <tbody>
                ${state.bloodBanks.map((bank) => `
                  <tr>
                    <td>
                      <div class="cell-primary">${escapeHtml(bank.code)} ${bank.isHub ? '· HQ' : ''}</div>
                      <div class="cell-sub">${escapeHtml(bank.name)}</div>
                    </td>
                    <td class="mono" style="${bank.inventory['O-'] <= 8 ? 'color:var(--warn);font-weight:700;' : ''}">${bank.inventory['O-']}</td>
                    <td class="mono">${bank.inventory['O+']}</td>
                    <td class="mono">${bank.inventory['A-']}</td>
                    <td class="mono">${bank.inventory['B-']}</td>
                    <td class="mono">${bank.inventory['AB-']}</td>
                    <td class="mono"><strong>${totalInventory(bank)}</strong></td>
                    <td>
                      <button class="btn btn-secondary btn-sm" data-restock-bank="${escapeHtml(bank.id)}" data-restock-type="${escapeHtml(selectedType)}" type="button">+4U ${escapeHtml(selectedType)}</button>
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  `;
}
