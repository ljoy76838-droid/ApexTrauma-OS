import { TraumaStore } from './store.js';
import { TelemetrySimulator } from './simulator.js';

export const bus = new EventTarget();

function emit(name, data) {
  bus.dispatchEvent(new CustomEvent(name, { detail: data }));
}

export const store = new TraumaStore({
  persist: true,
  onEvent: (eventName, payload) => {
    if (eventName === 'state:sync') {
      emit('state:sync', { ...payload, snapshot: store.getSnapshot() });
    } else {
      emit(eventName, payload);
    }
  }
});

export const simulator = new TelemetrySimulator(store, { tickMs: 1000 });
simulator.start();

export function downloadBlob(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
