import { escapeHtml, formatTimeAgo, alertBadgeClass } from '../utils.js';

export function renderAlerts(state, ctx) {
  const filter = ctx.alertFilter || 'active';
  const q = ctx.searchQuery.toLowerCase();

  const filteredAlerts = state.alerts.filter((a) => {
    if (filter === 'active') return a.status === 'active';
    if (filter === 'acknowledged') return a.status === 'acknowledged';
    if (filter === 'resolved') return a.status === 'resolved';
    return true;
  }).filter((a) => !q || `${a.id} ${a.title} ${a.message} ${a.category}`.toLowerCase().includes(q));

  const auditList = state.auditLog.filter(
    (entry) => !q || `${entry.type} ${entry.actor} ${entry.message}`.toLowerCase().includes(q)
  );

  const countActive = state.alerts.filter((a) => a.status === 'active').length;
  const countAck = state.alerts.filter((a) => a.status === 'acknowledged').length;
  const countRes = state.alerts.filter((a) => a.status === 'resolved').length;

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Alerts &amp; Audit Log</h1>
        <p class="page-subtitle">Escalation console for live clinical thresholds and immutable operational event history</p>
      </div>
      <div class="page-actions">
        <a class="btn btn-secondary btn-sm" href="/api/export/json" download="apextrauma-snapshot.json">Export Snapshot JSON</a>
        <button class="btn btn-secondary btn-sm" data-action="export-csv" type="button">Export Census CSV</button>
      </div>
    </div>

    <div class="grid-2">
      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Clinical Alert Queue</h2>
          <div class="segmented">
            <button class="seg-btn ${filter === 'active' ? 'active' : ''}" data-alert-filter="active" type="button">Active (${countActive})</button>
            <button class="seg-btn ${filter === 'acknowledged' ? 'active' : ''}" data-alert-filter="acknowledged" type="button">Ack'd (${countAck})</button>
            <button class="seg-btn ${filter === 'resolved' ? 'active' : ''}" data-alert-filter="resolved" type="button">Resolved (${countRes})</button>
            <button class="seg-btn ${filter === 'all' ? 'active' : ''}" data-alert-filter="all" type="button">All</button>
          </div>
        </div>
        <div class="panel-body flush">
          ${filteredAlerts.length ? `
            <div class="feed-list">
              ${filteredAlerts.map((a) => `
                <div class="feed-item">
                  <div class="feed-content">
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
                      <div style="display:flex; align-items:center; gap:7px;">
                        <span class="badge ${alertBadgeClass(a.severity)}">${escapeHtml(a.severity.toUpperCase())}</span>
                        <span class="badge badge-neutral">${escapeHtml(a.category)}</span>
                        <span class="cell-primary" style="font-size:13px;">${escapeHtml(a.title)}</span>
                      </div>
                      <span class="feed-meta">${formatTimeAgo(a.createdAt)}</span>
                    </div>
                    <div class="cell-sub" style="margin-top:5px;">${escapeHtml(a.message)}</div>
                    <div style="display:flex; align-items:center; justify-content:space-between; margin-top:10px; gap:8px; flex-wrap:wrap;">
                      <span class="feed-meta">${a.id}${a.acknowledgedBy ? ` · Ack by ${escapeHtml(a.acknowledgedBy)}` : ''}${a.status === 'resolved' ? ' · RESOLVED' : ''}</span>
                      <div style="display:flex; gap:6px;">
                        ${a.status === 'active'
                          ? `<button class="btn btn-secondary btn-sm" data-alert-action="acknowledge" data-alert-id="${escapeHtml(a.id)}" type="button">Acknowledge</button>
                             <button class="btn btn-danger btn-sm" data-alert-action="escalate" data-alert-id="${escapeHtml(a.id)}" type="button">Escalate</button>`
                          : ''}
                        ${a.status !== 'resolved'
                          ? `<button class="btn btn-primary btn-sm" data-alert-action="resolve" data-alert-id="${escapeHtml(a.id)}" type="button">Resolve</button>`
                          : ''}
                      </div>
                    </div>
                  </div>
                </div>`).join('')}
            </div>`
            : `<div class="empty-state"><strong>No alerts in this bucket</strong>System thresholds are clear for this filter.</div>`}
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Immutable Audit Log</h2>
            <div class="panel-subtitle">Showing ${auditList.length} timestamped events</div>
          </div>
        </div>
        <div class="panel-body flush" style="max-height: 620px; overflow-y: auto;">
          <div class="feed-list">
            ${auditList.map((e) => `
              <div class="feed-item">
                <span class="badge badge-neutral" style="font-size:9.5px; height:19px; flex-shrink:0;">${escapeHtml(e.type.toUpperCase())}</span>
                <div class="feed-content">
                  <div class="feed-msg">${escapeHtml(e.message)}</div>
                  <div class="feed-meta">${escapeHtml(e.actor)} · ${new Date(e.at).toLocaleTimeString()} (${formatTimeAgo(e.at)})</div>
                </div>
              </div>`).join('') || `<div class="empty-state">No log entries match your search.</div>`}
          </div>
        </div>
      </section>
    </div>
  `;
}
