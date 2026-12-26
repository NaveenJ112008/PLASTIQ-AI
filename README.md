# PLASTIQ AI
### Intelligent Waste Detection, Collection & Regional Pollution Monitoring System 
**Tagline:** *Detect. Report. Collect. Restore.*

An Engineering Design & Technology (IDT) platform grounded in field observations from the Dry Waste Collection Centre at **Janaki Rama Layout, Geddaalahalli, Vadarapalya, Hennur Gardens, Bengaluru, Karnataka**.

---

## Architecture & Tech Stack
- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, `@vis.gl/react-google-maps`
- **Backend:** Node.js + Express (`server.ts`)
- **Real-Time Sync:** Authenticated Server-Sent Events (`/api/events` via `Authorization: Bearer`) synchronizing reports, assignments, proof uploads, verification, and live GPS updates across open dashboards immediately
- **Persistent Database:** SQLite (`better-sqlite3`, auto-initialized and idempotently migrated in `plastiq.db`) with parameterized queries, `scrypt` password hashing, and server-side Bearer session tokens + RBAC middleware
- **AI Engine:** Server-side `@google/genai` for waste photo categorization/estimation and aerial hotspot screening (with clearly labeled Demo Analysis Mode when `GEMINI_API_KEY` is not set)
- **Maps & Routing:** Google Maps Platform (`@vis.gl/react-google-maps`, `AdvancedMarker`, Satellite/Standard layers, Routes API `Route.computeRoutes()`) with a fallback coordinate map when running offline without a Maps key

---

## Pre-Seeded Demo Accounts
| Role | Display Name | Email | Password | Scope |
| :--- | :--- | :--- | :--- | :--- |
| **Super Admin** | **Naveen J (Super Admin)** | `creator@plastiq.ai` | `Creator@2026` | Unrestricted control across all regions, Heads, centres, users, fleet, live location monitoring, satellite monitoring & CSV export |
| **Head (Hennur DWCC)** | Hennur DWCC Head | `head.hennur@plastiq.ai` | `Head@2026` | Select **DWCC Hennur Gardens** on Head Login; strictly scoped on backend |
| **Head (KR Puram DWCC)** | KR Puram DWCC Head | `head.krpuram@plastiq.ai` | `Head@2026` | Select **DWCC KR Puram East** on Head Login; strictly scoped on backend |
| **Head (Hebbal DWCC)** | Hebbal DWCC Head | `head.hebbal@plastiq.ai` | `Head@2026` | Select **DWCC Hebbal & Yelahanka North** on Head Login; strictly scoped on backend |
| **Head (Yelahanka DWCC)** | Srinivas Murthy (Head - Yelahanka) | `head.yelahanka@plastiq.ai` | `Head@2026` | Select **DWCC Yelahanka New Town** on Head Login; strictly scoped on backend |
| **Public Citizen User** | Citizen Account | `citizen@plastiq.ai` | `Citizen@2026` | Submit reports, AI analysis, GPS/live location sharing, Route Map, track driver details in **My Waste Reports** |
| **Driver / Cleaner** | Ravi Kumar | `driver.ravi@plastiq.ai` | `Driver@2026` | Restricted task interface (accept tasks, live GPS sharing toggle, after-cleaning proof upload) |

> **Security Note:** Collection Centre Head accounts must select their assigned DWCC at login. The backend rejects login or data requests for any other centre with HTTP `403`. Seeded records are labeled `DEMO DATA`; newly submitted reports are labeled `LIVE`. All timestamps are stored as UTC ISO 8601 in SQLite and converted dynamically to **`Asia/Kolkata` (`IST`)** for display and CSV export.

## Separate Fictional QA Test Dataset
Added non-destructively alongside existing demo records (password for all test accounts: `Test@2026`):
| Role | Name | Email | Assigned Area / Vehicle |
| :--- | :--- | :--- | :--- |
| **Head** | Test Head Hennur | `test.head.hennur@plastiq.test` | DWCC Hennur Gardens |
| **Head** | Test Head KR Puram | `test.head.krpuram@plastiq.test` | DWCC KR Puram East |
| **Public User** | Test Citizen 01 | `test.citizen01@plastiq.test` | Hennur |
| **Driver / Cleaner** | Test Driver Ravi | `test.driver.ravi@plastiq.test` | DWCC Hennur Gardens · `TEST-KA-01` |
| **Driver / Cleaner** | Test Driver Arun | `test.driver.arun@plastiq.test` | DWCC KR Puram East · `TEST-KA-02` |

---

## API Keys & Environment Configuration
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Edit `.env` with your own keys (never commit `.env` or hardcode keys in source code):

| Variable | Where Used | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | **Server-side only** (`server/gemini.ts`) | Real Gemini Vision waste photo analysis & aerial hotspot screening. If omitted, Demo Analysis Mode runs clearly labeled. |
| `VITE_GOOGLE_MAPS_API_KEY` | **Client-side** (`src/components/GoogleMapPanel.tsx`) | Interactive Google Maps, Standard/Satellite toggle, and Routes API (`Route.computeRoutes()`). Restrict by HTTP referrer in Google Cloud Console. |
| `SESSION_SECRET` | Server-side (optional) | Signs auth sessions; defaults to a random runtime secret if blank. |
| `PORT` | Server-side (default `3000`) | Unified server port. |

> **Database Note:** All existing data in `plastiq.db` is preserved automatically via safe, non-destructive startup migrations. For multi-instance cloud deployments, you can later migrate the SQLite schema in `server/db.ts` to a hosted PostgreSQL/Cloud SQL database without changing the frontend API contracts.

---

## Running Locally on Your Laptop
1. Install **Node.js 20+** from `https://nodejs.org`
2. Install packages:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env` and add your keys (optional for demo/fallback mode)
4. Start the unified app server:
   ```bash
   npm run dev
   ```
5. Open **`http://localhost:3000`** in your browser.

---

## Beginner Testing Guide

### 1. Test Role & Area-Locked Login
- Open **Sign In** and verify all 4 options appear: **Super Admin Login**, **Collection Centre Head Login**, **Public User Login**, and **Driver / Cleaner Login**.
- Sign in as **Super Admin** (`creator@plastiq.ai` / `Creator@2026`) — no area selection is required, and you will see **Naveen J (Super Admin)**.
- Sign out and choose **Collection Centre Head Login**. Select **DWCC Yelahanka New Town** and try logging in with `head.hennur@plastiq.ai` — the backend blocks it (`403`). Then select **DWCC Hennur Gardens** and sign in successfully.

### 2. Test GPS & Share Live Location (Public User)
- Sign in as **Public User** (`citizen@plastiq.ai` / `Citizen@2026`).
- Open **Share Live Location** in the sidebar:
  - Click **Share Current Location Once** to capture a single GPS reading.
  - Click **Start Live Location Sharing** to stream real browser coordinates via `watchPosition`.
  - Click **Stop Location Sharing** at any time to stop immediately.
  - If your browser blocks GPS, use **Manual Location Entry** or click the map to pin coordinates.
- On **Report Waste**, you can also use **Use My GPS**, optionally toggle **Share live GPS while submitting this report**, adjust the pin on the map, analyze a photo, and submit.

### 3. Test Route Map (Public User)
- Open **Route Map** in the sidebar.
- Click **Show My Current Location** (if GPS permission is granted) to display your blue pulsing pin alongside all DWCC centres and your submitted reports (Red = Pending, Amber = Assigned, Green = Cleared).
- Choose a report from the dropdown to compute the road route via Google Maps Routes API (`Route.computeRoutes()`):
  - If a driver is assigned with coordinates: **Driver → Waste Site → DWCC**.
  - If awaiting assignment: **Waste Site → Assigned DWCC**.
- Check the starting point, destination, distance, estimated duration, and driver timestamp honesty note.

### 4. Test Driver Assignment & Real-Time Sync
- Open two browser windows side-by-side:
  - Window A: **Public User** on **My Waste Reports** (unassigned reports display **Awaiting Driver Assignment**).
  - Window B: **Collection Centre Head** (`head.hennur@plastiq.ai` at DWCC Hennur Gardens).
- Submit a new waste report in Window A → it appears live in Window B.
- In Window B, assign a driver & vehicle to that report → Window A immediately updates from **Awaiting Driver Assignment** to show the driver name, authorized phone, vehicle number, assignment timestamp, expected collection time, and last available location.
- Sign in as **Driver / Cleaner** (`driver.ravi@plastiq.ai` / `Driver@2026`), click **Accept Task & Start Route**, optionally toggle **Enable Live GPS Sharing** (or **Simulate Demo Advance**), then upload an after-cleaning photo.
- In **Super Admin → Live Location Monitoring**, filter by Region, Collection Centre, Driver, or Task Status to monitor `LIVE GPS` vs `LAST KNOWN` / `SIMULATED (DEMO)` / `UNAVAILABLE` states on the map and table.

---

## Project Source Structure
```text
├── server.ts                          # Express server, SSE real-time hub, RBAC & REST API
├── server/
│   ├── db.ts                          # SQLite schema, safe migrations & Bengaluru seed data
│   └── gemini.ts                      # Server-side Gemini Vision waste & aerial analysis
├── src/
│   ├── main.tsx                       # App entrypoint & Google Maps quota listener
│   ├── App.tsx                        # Unified role-isolated shell & SSE subscription
│   ├── types.ts                       # Shared TypeScript interfaces & asset paths
│   ├── lib/api.ts                     # Bearer API client, exact timestamps & SSE client
│   └── components/
│       ├── BrandLogo.tsx              # PLASTIQ AI brand emblem
│       ├── LandingPage.tsx            # Public landing page & Bengaluru regional snapshot
│       ├── FieldVisitPage.tsx         # Hennur Gardens DWCC field visit insights
│       ├── AuthModal.tsx              # 4-role login + Head DWCC area selector + registration
│       ├── CreatorDashboard.tsx       # Super Admin dashboard, Live Locations & Head edit/reassign
│       ├── HeadDashboard.tsx          # Scoped DWCC Head dispatch & verification console
│       ├── UserDashboard.tsx          # Public portal, Report Waste, Route Map, Live Location & tracker
│       ├── DriverTaskInterface.tsx    # Restricted Driver route, live GPS toggle & proof upload
│       ├── GoogleMapPanel.tsx         # @vis.gl/react-google-maps + Satellite + Routes API
│       ├── SatelliteMonitoringView.tsx# Super Admin / Head regional map & aerial AI analyzer
│       ├── CentreManagementView.tsx   # Smart Collection Centre intake & storage tracking
│       └── NotificationsView.tsx      # In-app workflow notifications feed
└── .env.example                       # Environment variable template
```

