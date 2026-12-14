# GreenAlert — Golden-Hour Emergency Coordination for Mumbai

> **Route to the hospital that is ready, not merely the nearest.**

**Purpose of this README:** PPT-ready source material for **Singularity 2.0, PS-01 — Golden-Hour Ambulance Routing & Hospital Pre-Alert (Healthcare & Smart Mobility, Mumbai)**. It follows the official problem statement and 30-mark rubric, and distinguishes code-backed features, simulated data and proposed improvements. This is not a production-ready medical system.

**Official brief:** [PS-01 problem statement and submission requirements](https://d8it4huxumps7.cloudfront.net/uploads/attachements/files/809b8e4b-b9d5-4dcb-83b9-18d0446dd2ba.pdf) (pp. 1–2).

### Mandatory submission requirements
- Submit a **PowerPoint (.pptx)** using the official provided template. This PDF is the problem statement, not the template; obtain the actual template before creating the deck.
- A working prototype is optional for the online round; use GreenAlert's existing prototype as evidence.
- No specific slide count is stated in the PDF. Its suggested content sequence is optional; preserve mandatory sections and formatting in the actual template.
- Label actual geographic/routing data, simulated telemetry and proposed integrations separately.
- Recommendations must support trained crews and dispatchers, never override clinical judgement or delay an ambulance.
- Address privacy, unreliable connectivity, safety and multi-city scalability.
- The online round uses the common PS-01 problem statement; final hackathon track rules are separate.

**Repository:** [ryuma04/green-alert](https://github.com/ryuma04/green-alert)  
**Project status:** Existing software prototype using a simulated emergency-response environment.  
**Target users:** Dispatch operators, ambulance crews, receiving emergency departments and patient families.

## 1. Problem understanding & relevance — 5 marks

### The problem
The official PS-01 brief identifies a hospital-readiness and coordination gap: a nearby facility may lack required resources, meaning another transfer could be necessary. Mumbai-specific factors highlighted in the organizer's brief include:
- Peak-hour variable travel times on WEH, EEH, LBS Marg, JVLR and the Sion–Panvel corridor.
- Monsoon waterlogging in Hindmata and Kurla, plus connectivity loss in tunnels/underpasses.
- Uneven specialist and ICU availability between southern, central and suburban Mumbai and adjoining metropolitan areas.
- Fragmented dispatch across 108, private operators, BMC and hospitals, with traffic coordination involving Mumbai Police.

Dispatchers and crews need to consider multiple changing factors at once:
- Available ICU/ER beds, ventilators and appropriate specialists.
- Travel duration affected by arterial congestion, peak hours and monsoon waterlogging.
- Whether hospital availability information is current or stale.
- Whether a receiving emergency department knows an ambulance is coming.

The risks GreenAlert aims to address are avoidable transfers, uncertainty about hospital readiness, delayed preparation and fragmented communication. These themes come from the official PS-01 brief (p. 1). The prototype models the gaps; it does not independently establish their prevalence or quantify them using field data.

### Who needs what?

| Stakeholder | Need |
|---|---|
| Dispatcher | Compare hospitals by suitability, readiness and ETA, with explainable alternatives. |
| Ambulance crew | Know the receiving hospital, route, backup options and handover status. |
| Hospital ER team | Receive advance notice and update resource availability. |
| Family | Know destination, ETA and milestones without exposing clinical details. |

**PPT visual:** A before/after workflow. Before: dispatch → nearest hospital → possible mismatch → secondary transfer. After: readiness-aware matching → dispatch + pre-alert → coordinated arrival. Show this as a possible failure path, not as a claim that all current services operate this way.

## 2. Innovation & solution design — 5 marks

GreenAlert combines hospital selection, route risk and communication in one shared workflow. Instead of ranking on distance alone, it evaluates whether a destination can provide the resources indicated by the case, how long the journey might take, and how trustworthy the reported capacity is.

### How it works

1. Dispatcher selects an incident location and enters synthetic patient notes/vitals.
2. A FastAPI rule-based text triage engine extracts an emergency category and required capabilities.
3. Go shortlists up to eight nearby registered hospitals, queries OSRM routes concurrently and uses local estimated routes when needed.
4. The matching engine scores hospitals and returns the top three with reasons, warnings, estimated ETA and backup options.
5. Dispatcher selects a destination; the backend assigns an ambulance, increments an inbound bed reservation counter and sends an ER pre-alert.
6. The crew and hospital views display case updates. The prototype can model diversion if the receiving hospital's ICU capacity drops to zero.
7. A family tracking view shows destination, ETA and milestones.

### Hospital matching: the core differentiator

The prototype's explainable weighted score is implemented in `ai-service/app/scoring.py`.

| Component | Maximum weight | Why it matters |
|---|---:|---|
| Clinical capability match | 38 | Does the hospital have the indicated capabilities/resources? |
| Readiness estimate | 30 | Can the hospital receive the case based on reported capacity? |
| ETA score | 24 | How soon can the ambulance reach the hospital? |
| Data confidence | 8 | How fresh and credible is the capacity feed? |
| **Total before penalties** | **100** | |

The engine subtracts 35 points when required ICU capacity is absent, 12 points per missing required capability, and 10 points if the route intersects a flood zone. It bounds the final score to 1–99, sorts candidates and explains the result.

The freshness model distinguishes recent API-style feeds, manual updates and stale/offline estimates. Reservation-aware ICU capacity is calculated as reported available ICU beds minus inbound reserved beds, floored at zero.

**Why it is different:** A nearby hospital with missing resources can rank lower than a farther, better-equipped hospital. The prototype also provides p50/p90-labelled ETA estimates and a warning if the top recommendation exceeds its heuristic stability window.

**Important:** This is deterministic, rule-based AI/decision support, not a trained ML model or a clinically validated triage system. Score penalties are not hard safety exclusions. The uncertainty and stability estimates are heuristic, not validated clinical or statistical predictions. A qualified human must make real clinical decisions.

### Mumbai routing, hospital pre-alert and capacity loss

- **Route and ETA:** OSRM road geometry and nominal duration, adjusted through heuristic time-of-day, corridor, rush-hour and monsoon factors. The prototype attempts waterlogging detours and provides estimated local fallback routes; it does not ingest live traffic.
- **Pre-alert payload:** Case reference, minimized clinical summary, category, severity, indicated resource needs, available vitals and ETA. Hospital staff in the demo can acknowledge the alert and change reported readiness.
- **Update frequency:** Dispatch pre-alert on assignment; simulated route/state updates via SSE around every two seconds when movement changes, T−5 and T−2 minute milestones, plus vital and diversion events. The demo runs accelerated simulated movement, not actual travel.
- **Real deployment proposal:** Deliver clinically relevant changes promptly, coalesce routine ETA/GPS updates at an agreed cadence, track acknowledgements and retry failures; ambulance operations must not wait on an application.
- **Loss of capacity:** The current demo can rerank/divert an en-route ambulance when its destination reports zero ICU capacity. A separate, supervised **on-arrival transfer workflow** (confirmed alternate destination, assisted handover, authorized transport coordination and notification) is proposed, not implemented. Real transfer decisions belong to qualified clinical staff.

### Prototype features and evidence

| Feature | Why it helps | Evidence to show in PPT |
|---|---|---|
| Dispatch console | Compare recommended hospitals with nearest destination | Top-three scoring and explanation cards |
| Mumbai-aware routing | Model congestion and waterlogging, with fallback | Map and simulation controls |
| Capacity-aware pre-alert | Coordinate expected arrival and resources | Dispatch and hospital pre-alert screens |
| Dynamic diversion | Demonstrate response to lost capacity | Before/after hospital destination |
| Tunnel-offline mode | Cache case/backup options and queue vital updates locally | Crew console |
| Family tracking | Provide destination and ETA without clinical details in that view | Family tracker |

## 3. Technical implementation — 5 marks

### Architecture

```mermaid
flowchart TD
    UI["Next.js / React frontend<br/>Dispatch · Crew · Hospital · Family"]
    GO["Go backend<br/>REST APIs · SSE · Dispatch orchestration"]
    AI["Python FastAPI service<br/>Rule-based triage · ETA · Readiness · Ranking"]
    ST["In-memory state<br/>Hospital registry · Cases · Reservations"]
    RT["OSRM / OpenStreetMap<br/>Route geometry + local fallback"]
    UI <-->|REST + live SSE updates| GO
    GO <-->|HTTP / JSON| AI
    GO <--> ST
    GO <--> RT
```

| Layer | Technology | Role |
|---|---|---|
| Frontend | Next.js, React, TypeScript, Tailwind CSS, Leaflet | Four stakeholder views, maps, status and interaction |
| Backend | Go, standard HTTP server, REST, Server-Sent Events (SSE) | Shared state, dispatch, pre-alerts, resource updates and diversion |
| Decision engine | Python, FastAPI, Pydantic | Triage rules, corridor ETA, data freshness, multi-objective score |
| Routing | OSRM / OpenStreetMap + local fallback | Road-route lookup, waterlogging-aware detour attempts |
| Prototype data | Go in-memory maps; browser localStorage for crew cache | Seeded hospital/case state and offline simulation |

### Implementation evidence

- `frontend/app/dispatch/page.tsx` — emergency inputs, evaluation, comparison and dispatch.
- `frontend/app/ambulance/page.tsx` — route, cached backups and offline queue.
- `frontend/app/hospital/page.tsx` — readiness updates and pre-alert acknowledgement.
- `frontend/components/FamilyTrackerClient.tsx` — family status view.
- `backend/internal/api/router.go` — REST endpoints and SSE.
- `backend/internal/store/engine.go` — reservations, dispatch, diversion, fallbacks and shared state.
- `backend/internal/routing/osrm.go` — OSRM lookup, detour calculation and local fallback.
- `ai-service/app/triage.py` and `scoring.py` — decision support logic.
- `backend/internal/city/mumbai.go` — Mumbai demo data.

The repo contains automated test cases for triage extraction, preference for a ready hospital over an unready nearer one, stale readiness, health endpoints and a backend dispatch/diversion/family-view flow. These are test assets, not independently verified passing results.

### Key API examples

| Operation | Endpoint |
|---|---|
| Evaluate options | POST /api/v1/emergencies/evaluate |
| Dispatch | POST /api/v1/emergencies/dispatch |
| Stream shared updates | GET /api/v1/stream |
| Update readiness | PATCH /api/v1/hospitals/{id}/readiness |
| Acknowledge pre-alert | POST /api/v1/cases/{id}/ack |
| Submit crew vitals | POST /api/v1/cases/{id}/vitals |
| Get family status | GET /api/v1/family/{token} |

## 4. Feasibility & scalability — 5 marks

### What data exists today?

| Data | Prototype reality | Real-world integration requirement |
|---|---|---|
| Hospital locations and wards | 14 seeded facilities in Mumbai and Navi Mumbai, labelled by repository as geographic baselines | Validate locations and capabilities with authoritative hospital records |
| Ambulances | 4 simulated units and simulated movement | Authorized dispatch/GPS integration |
| Flooding | 5 seeded hotspots with simulated activation | Verified, timely road closure and flood feeds |
| Bed/specialist readiness | Simulated API, manual portal and offline modes | Hospital system partnerships or authenticated manual check-ins |
| Routes | OSRM lookup when available; local estimated fallback | Reliable routing infrastructure and validated traffic data |
| Cases and vitals | Synthetic presets/demo inputs | Authorized data access and clinical governance |

### What is implemented versus what is proposed?

**Implemented in code:** working-flow components for four views, deterministic triage/ranking, hospital and ambulance simulation, route fallbacks, inbound reservation tracking, pre-alerts, SSE updates, simulated offline queue/cache and automatic diversion logic.

**Not implemented or not proven:** integrations with 108/BMC/hospital systems, real capacity telemetry, production database, field validation, production identity/access control and independently measured performance or medical benefit.

### Live readiness acquisition and no-feed fallback

| Feed | What exists in the prototype | Proposed operational approach |
|---|---|---|
| Recent API-style feed | Simulated availability and heartbeat; higher confidence | Authorized hospital bed-management adapters and timestamped resource updates |
| Manual portal | Simulated manual check-in and moderate confidence | Authenticated ER or ward staff updates |
| No live feed | Low-confidence heuristic estimate and freshness decay | Mark availability unconfirmed; use authorized confirmation/human-controlled fallback without delaying ambulances |

**Documented candidate schema:** Hospital ID, ward/location, hospital type, ICU/ER availability, ventilators, blood-bank readiness, capabilities, on-duty specialists, feed mode, heartbeat age, inbound reservations and route inputs. Future integration should define source, verification timestamp, freshness TTL and a common schema version.

**Suggested data sources from PS-01:** BMC/MCGM open data for hospital/ward baselines; OpenStreetMap for roads and locations; open routing engines such as OSRM/GraphHopper; simulated readiness feed with a documented schema. GreenAlert uses seeded geographic baselines, simulated readiness and OSRM; verify dataset accuracy, provenance and licenses before deployment.

### Realistic rollout (proposed)

1. **Controlled pilot:** Partner with a small hospital and ambulance network, validate capacity data and compare recommendations with human decisions; operate initially in shadow mode.
2. **Mumbai rollout:** Expand hospital coverage, add authenticated manual updates/API adapters, durable storage, monitoring and supervised dispatch.
3. **Multi-city expansion:** Extract the currently Mumbai-specific seed data and corridor factors into city configuration. Keep a shared readiness schema and reusable scoring interface; add city-level partitions, durable state and scalable event infrastructure.

### Privacy, safety and practical risks

| Risk | Current prototype / required improvement |
|---|---|
| Stale hospital capacity | Confidence labels and estimates exist; verify availability before any real dispatch and implement authoritative capacity confirmation. |
| Unsuitable ranking or diversion | Reasons, warnings and override field exist; add validated hard clinical constraints, escalation, bounded request deadlines and human review. Demo auto-diversion must not override clinical judgement in deployment. |
| Duplicate reservation / no available ambulance | In-process mutex and counters exist; production requires transactional capacity checks, reservation expiry and strict vehicle availability rules. |
| Weak connectivity | Local cache and queued vitals exist; harden retry/acknowledgement (current demo may clear failed queued updates) and secure local storage. |
| Privacy and access | Hospital/family views minimize shared fields; production needs authenticated role-based access, secure random expiring tracking tokens, restricted SSE/snapshot endpoints, encryption, retention safeguards and a privacy review. |
| External route service dependency | Local estimate fallback exists; label low-confidence routes and validate against operational road conditions before relying on them. |

Do not claim DPDP Act compliance merely because reduced-field views exist. The prototype is for synthetic demos only and should not handle real patient data in its current form.

## 5. Impact & SDG alignment — 5 marks

### Intended impact
- Reduce time lost to unsuitable destinations and secondary transfers.
- Improve coordination by allowing receiving ERs to prepare before arrival.
- Maintain continuity of shared information through routing changes and weak connectivity.
- Reduce unnecessary uncertainty for families.

### Metrics for an honest prototype presentation

The dispatch prototype reports total dispatches, active cases, estimated minutes saved, potential secondary transfers avoided and auto-diversions. Estimated minutes saved includes a hard-coded 28-minute secondary-transfer assumption in one counterfactual branch and minimum-value floors; this is **not observed field evidence**.

| Outcome | Proposed pilot measurement |
|---|---|
| Faster access to appropriate care | Time from dispatch to arrival at a confirmed suitable facility |
| Fewer unnecessary transfers | Secondary-transfer rate versus baseline |
| Better coordination | Pre-alert acknowledgement time/rate |
| Reliable recommendations | Readiness confirmation rate, mismatch/override rate |
| Resilience | Successful offline update delivery and fallback usage |

Do not present invented percentage improvements, lives saved or actual Mumbai-wide impact. Compare nearest-only and readiness-aware routing on the same synthetic cases; label all results simulated and show the test conditions.

### Sustainable Development Goals (all four specified in PS-01)

- **SDG 3 — Good Health and Well-being (primary):** Supports timely access to appropriate emergency care and care coordination.
- **SDG 11 — Sustainable Cities and Communities (supporting):** Supports resilient urban emergency-response coordination during congestion and flooding.
- **SDG 9 — Industry, Innovation and Infrastructure (supporting):** Introduces interoperable, adaptable digital coordination infrastructure.
- **SDG 17 — Partnerships for the Goals (supporting):** Encourages standardized coordination among public/private hospitals, ambulance operators, municipal agencies and traffic authorities. These are prospective partners; no partnerships are claimed as confirmed.

## 6. Presentation & communication — 5 marks

Use the **official PowerPoint template** and preserve its required format and slide constraints. The following maps the official suggested content to presentation evidence, **not a required number of slides**. Combine sections if necessary.

| Content block | Main message | Recommended visual | Rubric coverage |
|---|---|---|---|
| Title | GreenAlert: ready, not merely nearest; Singularity 2.0 PS-01 | Title + actual prototype screenshot + repo/demo links if allowed | Communication |
| Problem and Mumbai context | Readiness information, peak-hour travel, flooding, coordination | Before/after workflow | Problem |
| Target users and pain points | Dispatch, crew, hospital and family needs | Aligned stakeholder diagram | Problem |
| Solution and matching | Ranking beyond distance | Weighted 38/30/24/8 score graphic + synthetic comparison | Innovation, technical |
| Architecture and data flow | Built three-layer prototype with registry and OSRM | Architecture diagram and real screens | Technical |
| Readiness data and fallback | API, manual and missing feed modes; provenance | Feed/freshness diagram | Feasibility, technical |
| Routing and pre-alert | Corridor-aware routes, ER alerts, acknowledgement and diversion | Actual prototype screenshot flow | Innovation, technical |
| Feasibility, privacy and safety | Resilient connectivity, clinical control and city scalability | Risk controls + rollout | Feasibility |
| Impact and SDGs | Proposed improved coordination and timely access | Honest pilot metrics + SDG 3/9/11/17 mapping | Impact, communication |

Create slides that judges can understand independently. Prioritize honest prototype evidence, concise headings, labeled diagrams and sources. Follow any additional slide count or naming rules supplied in the actual template or organizer's submission portal.

### Demo storyboard (use only synthetic cases)

1. Open `/dispatch`; select a sample Mumbai origin and a built-in synthetic cardiac scenario.
2. Run hospital evaluation. Show top options, ETA, readiness confidence and the nearest-hospital comparison.
3. Enable the peak-hour/monsoon or flood simulation and evaluate again. Show what changes if any; do not guarantee a changed result.
4. Dispatch the selected option. Open the hospital portal and acknowledge its pre-alert.
5. Open the ambulance console, demonstrate the simulated tunnel cache and local queue.
6. If safe for the demo, set the receiving hospital's simulated ICU availability to zero; show diversion and updated destination if triggered.
7. Open the generated family tracker and demonstrate the limited fields.

**Evidence capture:** Save screenshots of the actual UI, a short demo video and a case comparison taken from that run. Record the inputs and tag numerical outputs as simulated. Do not substitute fabricated UI mockups or medical claims.

## 7. Local demo setup

The project is split into `frontend/`, `backend/` and `ai-service/`. Start services in three terminals from the repository root.

```bash
# Terminal 1 — AI service, port 8001
cd ai-service
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn app.main:app --port 8001
```

```bash
# Terminal 2 — Go backend, port 8080
cd backend
go run ./cmd/server
```

```bash
# Terminal 3 — Next.js frontend, port 3000
cd frontend
npm ci
npm run dev
```

Use the Go and Node toolchains compatible with the versions declared in the project. The repo also provides `start-demo.ps1` for Windows after the dependencies are installed and the AI virtual environment is configured. Open http://localhost:3000.

To run included tests: `python -m pytest -q` from `ai-service/` and `go test ./...` from `backend/`. Full build and test execution have not been verified in this README preparation environment.

## 8. Final 30-mark submission checklist

- [ ] **Problem (5):** Explain Mumbai-specific challenges and the needs of dispatch, crews and hospitals.
- [ ] **Innovation (5):** Show why the weighted clinical-readiness-ETA-confidence score beats distance-only matching in a synthetic example.
- [ ] **Technical (5):** Show actual screens, architecture, code-backed logic and a credible validation plan.
- [ ] **Feasibility (5):** Be transparent about simulated data, integration, scale, safety, privacy and deployment gaps.
- [ ] **Impact (5):** Distinguish estimated/simulated metrics from future field measurements; justify SDGs 3, 9, 11 and 17.
- [ ] **Communication (5):** Make each slide readable without narration, label evidence, provide repository/demo links and proofread (team details and demo link to be added by the team).
- [ ] **Format:** Submit a .pptx using the official template; verify any additional constraints.
- [ ] **Design:** Explicitly show the four required constraints (privacy, reliability, safety and multi-city scalability).

**Source of truth:** Based on repository HEAD `418d30fdd947495847f2d86d4c7e58c1c4652bc6e3798c89626842cb12cef105` and the official Singularity 2.0 PS-01 problem statement, pp. 1–2 (including the 30-mark rubric). Verify the latest implementation before the final submission. External Mumbai statistics, hospital partnerships and field performance are not established by this repository and must not be invented.
