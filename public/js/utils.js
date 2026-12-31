export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatTimeAgo(iso) {
  if (!iso) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

export function formatETA(seconds) {
  if (!seconds || seconds <= 0) return 'ARR';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

export function esiBadgeClass(esi) {
  if (esi === 1) return 'badge-crit';
  if (esi === 2) return 'badge-warn';
  if (esi === 3) return 'badge-info';
  return 'badge-ok';
}

export function riskBadgeClass(risk) {
  if (risk === 'critical') return 'badge-crit';
  if (risk === 'high') return 'badge-warn';
  if (risk === 'moderate') return 'badge-info';
  return 'badge-ok';
}

export function alertBadgeClass(severity) {
  if (severity === 'critical') return 'badge-crit';
  if (severity === 'warning') return 'badge-warn';
  return 'badge-info';
}

export function bedStatusColor(status, patient) {
  if (status === 'available') return 'ok';
  if (status === 'cleaning') return 'warn';
  if (status === 'maintenance') return 'muted';
  if (patient && patient.metrics?.riskLevel === 'critical') return 'crit';
  if (patient && patient.metrics?.riskLevel === 'high') return 'warn';
  return 'info';
}

export function totalInventory(bank) {
  if (!bank || !bank.inventory) return 0;
  return Object.values(bank.inventory).reduce((sum, n) => sum + (Number(n) || 0), 0);
}
