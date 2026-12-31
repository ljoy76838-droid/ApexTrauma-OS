# ApexTrauma-OS

Real-time **Tactical Emergency Trauma Operating System, Blood Radar & ICU Telemetry Grid** built with zero external runtime dependencies on Node.js + Server-Sent Events (SSE) and a responsive clinical web interface.

![Node.js >= 18](https://img.shields.io/badge/Node.js-%E2%89%A518-14b8a6?style=flat-square)
![Real-Time SSE](https://img.shields.io/badge/Streaming-SSE%201Hz-38bdf8?style=flat-square)
![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-10b981?style=flat-square)

## Key Features

- **Real-Time Multi-Client Telemetry (`GET /api/stream`)** — Live 1 Hz Server-Sent Events stream pushes synchronized patient vitals, clinical scores, blood convoy positions, EMS ETAs, alerts, and mutations across every open browser tab with automatic reconnection.
- **Command Center** — Live KPI strip (census, bay occupancy, Central Vault blood reserve, active P1 alerts), priority trauma watchlist sorted by ESI & NEWS2, interactive bay occupancy matrix, inbound logistics feed, and live event stream.
- **Trauma Intake & Triage Board** — Filterable ESI 1–5 queue with patient admission modal, automatic **Shock Index** (`HR / SBP`), **MAP**, and **NEWS2** computation, instant bay assignment, clinical notes, discharge turnover, and CSV export.
- **ICU Telemetry Grid** — 60 fps HiDPI HTML5 Canvas monitors synthesizing live **Lead II ECG (P-QRS-T)**, **SpO2 plethysmograph**, and **ABP arterial pressure** waveforms synchronized to real-time server vitals. Includes strip freeze inspection and live bedside interventions (`Fluid Bolus`, `Transfuse 1U PRBC`, `Vasopressor Titration`, `Ventilator FiO2/PEEP Escalation`, `Stabilization`) that directly change physiological trajectories.
- **Blood Radar & Supply Chain** — Interactive geospatial radar canvas displaying Apex HQ, regional blood hubs, live moving MedDrone/Courier EV vectors, and inbound EMS aircraft. Includes an **ABO/Rh compatibility calculator**, one-click emergency blood dispatch with automatic ETA delivery into HQ inventory, and quick restock controls.
- **Dispatch & EMS Fleet** — Ground ALS/BLS/CCT and rotor-wing air-med tracking with live ETA countdowns, structured **MIST** pre-arrival handoff reports, unit dispatch form, and one-click *Receive & Admit Patient* workflow.
- **Alerts Console & Immutable Audit Log** — Threshold-based auto-alert engine with Acknowledge / Escalate / Resolve lifecycle, searchable audit trail, optional Web Audio alarm chime (muted by default), and JSON/CSV export.
- **Operational Polish** — Low-glare Surgical Slate dark mode and Clinical Daylight light mode toggle, responsive mobile sidebar, global search (`/`), keyboard shortcuts (`1–6`, `N`, `Esc`), scenario simulator (`Normal Flow`, `High Acuity`, `MCI Surge`), and atomic JSON persistence (`data/state.json`).

## Architecture

```
ApexTrauma-OS/
├── server.js               # HTTP server, static files, REST API & SSE broadcaster
├── lib/
│   ├── seed.js             # Initial Level-I trauma center dataset
│   ├── store.js            # Authoritative state, clinical scoring & atomic JSON persistence
│   └── simulator.js        # 1 Hz physiological drift, blood courier transit & EMS ETA engine
├── public/
│   ├── index.html          # Semantic HTML5 shell & navigation
│   ├── assets/logo.svg     # Vector brand mark
│   ├── css/                # tokens.css, layout.css, components.css
│   └── js/                 # app.js, api.js, charts.js, radar.js, audio.js, utils.js & views/
└── tests/
    └── api.test.js         # Automated unit & end-to-end API/SSE tests
```

## Quick Start

```bash
# Start the real-time server (no npm install required)
npm start

# Development mode with auto-reload
npm run dev

# Run automated test suite
npm test
```

Open `http://localhost:3000` in your browser (or open two tabs side-by-side to verify instant real-time synchronization).

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `/` | Focus global search |
| `1` – `6` | Switch between Command Center, Triage, ICU, Blood Radar, EMS Fleet, and Alerts |
| `N` | Open Admit Patient modal |
| `Esc` | Close active modal, drawer, or mobile sidebar |

## REST & Streaming API

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Server health, SSE client count, and tick counter |
| `GET` | `/api/state` | Full current snapshot with computed clinical metrics |
| `GET` | `/api/stream` | Real-time SSE stream (`snapshot`, `telemetry`, `state:sync`, `clients`) |
| `POST` | `/api/patients` | Admit a new trauma patient (auto-assigns bay & calculates NEWS2/SI) |
| `PATCH` | `/api/patients/:id` | Update ESI level, attending, notes, or discharge status |
| `POST` | `/api/patients/:id/assign-bed` | Assign or transfer a patient to a monitored bay |
| `POST` | `/api/patients/:id/intervention` | Trigger a bedside intervention altering live vitals |
| `PATCH` | `/api/beds/:id` | Update unoccupied bed status (`available`, `cleaning`, `maintenance`) |
| `POST` | `/api/blood/dispatch` | Dispatch blood units from a regional bank (live transit & auto-delivery) |
| `POST` | `/api/blood/restock` | Restock blood units at a specified bank |
| `POST` | `/api/fleet/dispatch` | Dispatch a standby EMS unit with MIST pre-arrival summary |
| `POST` | `/api/fleet/:id/receive` | Admit arriving EMS patient into an open bay and reset unit to standby |
| `PATCH` | `/api/alerts/:id` | `acknowledge`, `escalate`, or `resolve` a clinical alert |
| `POST` | `/api/simulation` | Pause/resume live engine or switch scenario (`normal`, `elevated`, `mci`) |
| `POST` | `/api/reset` | Reset state to baseline demo seed |
| `GET` | `/api/export/csv` | Download live patient census as CSV |
| `GET` | `/api/export/json` | Download full system snapshot as JSON |

## License

MIT
