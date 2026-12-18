# GreenAlert — Golden-Hour Emergency Coordination for Mumbai ( PROTOTYPE)

> **Route to the hospital that is ready, not merely the nearest.**

GreenAlert is a full-stack emergency coordination prototype built for **Singularity 2.0 (PS-01: Golden-Hour Ambulance Routing & Hospital Pre-Alert, Mumbai)**. It brings dispatchers, ambulance crews, hospital emergency departments, and patient families onto one real-time workflow so ambulances are matched to hospitals that are clinically ready—not just physically closest.

> **Prototype Disclaimer:** GreenAlert is a software prototype using seeded Mumbai geographic baselines, simulated hospital readiness feeds, and synthetic emergency scenarios. It is a decision-support tool designed to assist trained dispatchers and clinicians, not a clinically validated medical device or production dispatch system.

---

## Why Mumbai Needs Readiness-Aware Dispatch

In time-critical emergencies, routing an ambulance purely by straight-line distance or nearest-hospital lookup can fail when the destination lacks an open ICU bed, ventilator, or on-duty specialist—forcing a risky secondary transfer.

Mumbai's geography and traffic amplify this gap:
- **Corridor congestion & peak-hour volatility** across the Western Express Highway (WEH), Eastern Express Highway (EEH), LBS Marg, JVLR, and the Sion–Panvel corridor.
- **Monsoon waterlogging & dead zones**, including flood-prone pockets (such as Hindmata and Kurla) and connectivity drops in tunnels and underpasses.
- **Uneven specialist and ICU capacity** across South, Central, Suburban Mumbai, and Navi Mumbai.
- **Fragmented coordination** between dispatch operators, ambulance crews, receiving ER teams, and families waiting for updates.

### Stakeholder Workflow

| Stakeholder | What GreenAlert Gives Them |
|---|---|
| **Dispatcher** | Top-3 hospital recommendations ranked by clinical fit, readiness, ETA, and data confidence—alongside a direct comparison against the nearest hospital. |
| **Ambulance Crew** | Active route, cached backup hospitals, and an offline-resilient vitals queue for tunnels and weak-signal zones. |
| **Hospital ER Team** | Advance pre-alert with minimized clinical summary, indicated resource needs, live ETA, and one-click readiness updates. |
| **Patient Family** | Live destination, ETA, and milestone tracking via a scoped token—without exposing sensitive clinical notes. |

---

## Core Innovation & Features

### 1. Explainable Multi-Objective Hospital Matching (`ai-service/app/scoring.py`)
Instead of ranking by distance alone, GreenAlert evaluates each candidate hospital across four weighted dimensions before applying risk penalties:

| Scoring Component | Max Weight | What It Evaluates |
|---|---:|---|
| **Clinical Capability Match** | 38 | Whether the hospital has the indicated specialty/resources for the triage category |
| **Readiness Estimate** | 30 | Reservation-aware capacity (`available ICU beds − inbound reserved beds`, floored at zero) |
| **ETA Score** | 24 | Estimated travel time adjusted for Mumbai corridor, peak-hour, and monsoon heuristics |
| **Data Confidence** | 8 | Freshness and source credibility of the hospital's capacity feed |
| **Total (before penalties)** | **100** | Bounded to `1–99` after penalties (`−35` missing ICU, `−12` per missing capability, `−10` flood-zone intersection) |

- **Explainable by design:** Every recommendation surfaces clear reasons, warnings, and p50/p90-labelled ETA estimates with a stability-window indicator.
- **Human-in-the-loop:** Dispatchers can review alternatives and override recommendations; deterministic scoring never replaces clinical judgement.

### 2. Mumbai-Aware Routing & Waterlogging Detours
- Queries **OSRM / OpenStreetMap** concurrently for up to 8 shortlisted hospitals, applying heuristic corridor, rush-hour, and monsoon multipliers.
- Attempts waterlogging-aware detours around active flood hotspots and falls back gracefully to a local route estimator if external routing is unreachable.

### 3. Capacity-Aware Pre-Alerts & Inbound Reservations
- Selecting a hospital assigns an ambulance, increments its inbound reservation counter, and pushes a structured pre-alert (case reference, triage category, severity, resource needs, vitals, and ETA) to the receiving ER portal over **Server-Sent Events (SSE)**.
- Hospital staff can acknowledge the alert and update bed readiness in real time.

### 4. Dynamic En-Route Diversion & Offline Tunnel Resilience
- **Dynamic diversion:** If a receiving hospital's simulated ICU capacity drops to zero mid-transit, the backend reranks alternatives and demonstrates en-route diversion with updated notifications.
- **Tunnel-offline mode:** The crew console caches the active case and backup hospitals in browser `localStorage` and queues vital updates locally until connectivity returns.

---

## Technical Architecture

```mermaid
flowchart TD
    UI["Next.js / React Frontend<br/>Dispatch · Crew · Hospital · Family"]
    GO["Go Backend<br/>REST APIs · SSE Stream · Dispatch & Reservations"]
    AI["Python FastAPI Service<br/>Rule-Based Triage · Corridor ETA · Readiness · Scoring"]
    ST["In-Memory State<br/>Hospital Registry · Active Cases · Reservations"]
    RT["OSRM / OpenStreetMap<br/>Road Geometry + Local Fallback Estimator"]

    UI <-->|REST + SSE| GO
    GO <-->|HTTP / JSON| AI
    GO <--> ST
    GO <--> RT
```

| Layer | Stack | Key Responsibilities |
|---|---|---|
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind CSS, Leaflet | 4 role-focused views (`/dispatch`, `/ambulance`, `/hospital`, `/family/[token]`) |
| **Backend** | Go, standard `net/http`, REST, SSE | Shared state orchestration, inbound bed reservations, pre-alerts, diversion, OSRM client |
| **Decision Engine** | Python, FastAPI, Pydantic | Deterministic text triage (`triage.py`), corridor ETA, freshness decay, weighted scoring (`scoring.py`) |
| **Deployment** | Docker, Docker Compose, Caddy | Single-command containerized setup with reverse proxy and SSE streaming support |

### Key Code Modules & APIs
- **Frontend:** `frontend/app/dispatch/page.tsx`, `frontend/app/ambulance/page.tsx`, `frontend/app/hospital/page.tsx`, `frontend/components/FamilyTrackerClient.tsx`
- **Backend:** `backend/internal/api/router.go`, `backend/internal/store/engine.go`, `backend/internal/routing/osrm.go`, `backend/internal/city/mumbai.go`
- **AI Service:** `ai-service/app/triage.py`, `ai-service/app/scoring.py`

<details>
<summary>Core REST & SSE Endpoints</summary>

| Operation | Method & Path |
|---|---|
| Evaluate hospitals | `POST /api/v1/emergencies/evaluate` |
| Dispatch ambulance & pre-alert | `POST /api/v1/emergencies/dispatch` |
| Live state stream | `GET /api/v1/stream` |
| Update hospital readiness | `PATCH /api/v1/hospitals/{id}/readiness` |
| Acknowledge ER pre-alert | `POST /api/v1/cases/{id}/ack` |
| Submit crew vitals | `POST /api/v1/cases/{id}/vitals` |
| Scoped family tracker | `GET /api/v1/family/{token}` |

</details>

---

## Real-World Feasibility, Safety & Scalability

### Prototype vs. Production Readiness
- **Implemented in this prototype:** End-to-end 4-view workflow, deterministic triage & weighted scoring, 14 seeded Mumbai/Navi Mumbai hospital baselines, 4 simulated ambulances, 5 simulated flood hotspots, OSRM routing with local fallback, inbound reservation tracking, SSE updates, offline crew cache/queue, and simulated en-route diversion.
- **Required for production rollout:**
  - **Live integrations:** Authenticated adapters to hospital bed-management systems and 108/BMC dispatch feeds with explicit freshness TTLs (plus a low-confidence manual/unconfirmed fallback that never delays dispatch).
  - **Persistence & concurrency:** Durable database + transactional bed-reservation locks with expiry (replacing in-memory maps).
  - **Privacy & security:** Role-based authentication, encrypted transport, expiring high-entropy family tracking tokens, restricted SSE payloads, and formal DPDP Act compliance review.
  - **Clinical governance:** Validated hard clinical exclusion rules, human-approved diversion/transfer workflows, and shadow-mode pilot validation before live use.

### Rollout & Multi-City Scalability
1. **Shadow-Mode Pilot:** Validate capacity feed accuracy and compare GreenAlert recommendations against real dispatcher decisions with a small hospital network.
2. **Mumbai Expansion:** Add authenticated ER portals/API adapters, durable storage, and supervised dispatch.
3. **Multi-City Expansion:** Mumbai-specific baselines and corridor factors are isolated in city configuration (`CITY_ID=mumbai`), enabling new cities to onboard via configuration while sharing the core scoring and readiness schema.

---

## Expected Impact & SDG Alignment

GreenAlert targets three measurable operational improvements in emergency response:
- **Fewer secondary transfers** by matching clinical capability and real-time bed readiness before dispatch.
- **Faster ER preparation** via structured pre-alerts and arrival milestones (`T−5` / `T−2` min).
- **Continuity under degraded conditions** through route fallbacks and offline crew caching.

*(The prototype UI displays simulated counterfactual metrics for demonstration; real-world impact should be measured in a controlled pilot by comparing dispatch-to-appropriate-care time, secondary-transfer rate, and pre-alert acknowledgement latency against baseline.)*

### Sustainable Development Goals
- **SDG 3 — Good Health and Well-being (Primary):** Supports timely access to appropriate emergency care during the golden hour.
- **SDG 11 — Sustainable Cities and Communities:** Strengthens urban emergency-response resilience during congestion and monsoon flooding.
- **SDG 9 — Industry, Innovation and Infrastructure:** Provides modular, API-driven digital coordination infrastructure.
- **SDG 17 — Partnerships for the Goals:** Establishes a shared data contract across public/private hospitals, ambulance networks, and civic agencies.

---

## Running Locally & Deploying

### Option 1: Docker Compose (Recommended)
```bash
git clone https://github.com/ryuma04/green-alert.git
cd green-alert
cp .env.aws.example .env   # update with your host/IP if deploying remotely
docker compose --profile proxy up -d --build
```
See [deploy/aws-ec2.md](deploy/aws-ec2.md) for step-by-step AWS EC2 deployment instructions.

### Option 2: Run Services Manually (3 Terminals)

```bash
# Terminal 1 — AI Service (port 8001)
cd ai-service
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1 | macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn app.main:app --port 8001
```

```bash
# Terminal 2 — Go Backend (port 8080)
cd backend
go run ./cmd/server
```

```bash
# Terminal 3 — Next.js Frontend (port 3000)
cd frontend
npm ci
npm run dev
```

Open **http://localhost:3000** (on Windows, `start-demo.ps1` can also launch all three services once dependencies are installed).

### Running Tests
```bash
# AI service unit tests
cd ai-service && python -m pytest -q

# Go backend tests
cd backend && go test ./...
```
