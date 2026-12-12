# TalentPulse — Project Architecture & File-by-File Explanation

**HR & Recruitment — Structured Interview Scorecard & Hiring Pipeline** built in pure JavaScript (Node.js + Express + SQLite + React + Vite, with zero TypeScript source files).

---

## 1. Root Configuration & Tooling

- **`package.json`**: Configures the project as pure JavaScript ESM (`"type": "module"`), defines scripts (`dev`, `dev:server`, `dev:client`, `build`, `start`, `test`), declares runtime dependencies (`express`, `react`, `react-dom`, `react-router-dom`, `lucide-react`) and dev dependencies (`vite`, `@vitejs/plugin-react`), and overrides `rollup` with `@rollup/wasm-node` so Vite builds without native `.node` addons.
- **`vite.config.js`**: Configures Vite with `@vitejs/plugin-react` on port `5173` and proxies all `/api` requests to the Express backend at `http://localhost:3001` during development.
- **`index.html`**: HTML shell loading Google Fonts (`Inter` and `JetBrains Mono`), mounting the React app into `<div id="root">`, and loading `/src/main.jsx`.
- **`scripts/dev.js`**: Development launcher that spawns both `node --watch server/index.js` and `npx vite` together and forwards `SIGINT`/`SIGTERM` cleanly to both child processes.

---

## 2. Backend Database Layer (`server/db/`)

- **`server/db/schema.sql`**: Defines the relational SQLite schema with foreign keys enabled (`PRAGMA foreign_keys = ON`):
  - `users`: Stores personas (`TECHNICAL_INTERVIEWER`, `HIRING_MANAGER`, `TALENT_RECRUITER`).
  - `job_openings`: Stores role title and department.
  - `job_opening_members`: Join table linking `job_openings` and `users` (`INTERVIEWER`, `HIRING_MANAGER`, `RECRUITER`) for access control.
  - `rubric_criteria`: Stores per-opening evaluation categories, percentage `weight`, descriptions, and `anchors_json` (1–5 rating descriptions).
  - `candidates`: Stores applicant info, `resume_url`, `resume_text`, `job_opening_id`, `stage` (`APPLIED` through `REJECTED`), `stage_updated_at`, and `created_at`.
  - `stage_history`: Tracks `from_stage`, `to_stage`, `entered_at`, and `exited_at` on every pipeline move for time-in-stage and funnel analytics.
  - `interviews`: Stores scheduled rounds per candidate (`interviewer`, `interviewer_id`, `round_name`, `scheduled_at`).
  - `scorecards`: One-to-one with `interviews`, storing `overall_score`, `recommendation`, `notes`, `strengths`, `weaknesses`, and `submitted_at`.
  - `score_ratings`: Child rows per scorecard storing each criterion's integer `rating` (`1`–`5`).
- **`server/db/database.js`**: Exports `createDatabase()` and `getDb()` using Node's built-in `node:sqlite` (`DatabaseSync`), automatically creating `data/recruitment.sqlite` (or `:memory:` in tests) and executing `schema.sql`.
- **`server/db/seed.js`**: Idempotently populates 7 users, 3 job openings with weighted rubrics (Coding 40%, System Design 30%, Communication 30%), 10 candidates across all 6 stages, stage history, and interviews/scorecards (including pending interviews for Alex Rivera on candidates with peer feedback to exercise Blind Evaluation Mode, and Devon Brooks assigned only to `job-fullstack` to exercise `403` access control).

---

## 3. Backend Domain Services (`server/services/`)

- **`server/services/scoring.js`**:
  - Defines pipeline stage and recommendation constants (`PIPELINE_STAGES`, `RECOMMENDATIONS`, labels).
  - `normalizeCategory()`: Maps shorthand or full criterion names (`"Coding"` / `"Coding Skills"`, `"Communication"` / `"Communication & Collaboration"`).
  - `calculateWeightedScore(ratings, rubricCriteria)`: Validates ratings (`1`–`5`) and computes $S = \frac{\sum_{i=1}^{n} (r_i \times w_i)}{\sum_{i=1}^{n} w_i}$ rounded to 2 decimal places.
  - `getSystemRecommendation(score)`: Maps $S$ to `STRONG_HIRE` ($S \ge 4.2$), `LEAN_HIRE` ($3.2 \le S < 4.2$), `LEAN_NO_HIRE` ($2.2 \le S < 3.2$), or `STRONG_NO_HIRE` ($S < 2.2$).
- **`server/services/accessControl.js`**:
  - `signUserToken()` / `verifyUserToken()`: HMAC-SHA256 signed Bearer token utilities using `crypto.timingSafeEqual`.
  - `resolveRequestUser(db, req)`: Reads `Authorization: Bearer <token>` or `X-User-Id` header and loads the matching user row.
  - `canAccessJobOpening(db, userId, jobOpeningId)`: Verifies the user is assigned to the `JobOpening` in `job_opening_members` or directly assigned to an interview for that opening.
  - `isBlindModeActiveForUser(user, interviewsWithScorecards)`: Returns `true` if the user has any assigned interview for that candidate without a submitted scorecard.
- **`server/services/analytics.js`**:
  - `computeHiringAnalytics(db, { jobOpeningId })`: Computes:
    - Pipeline KPIs (`totalCandidates`, `activeInPipeline`, `offersExtended`, `offerConversionPct`, `globalMeanScore`, `globalStdDev`, `bottleneckStage`).
    - Conversion `funnel` across stages from `stage_history`.
    - `timeInStage` average and median hours/days per stage.
    - `interviewerSkew` comparing each interviewer's mean score, min/max spread, and standard deviation against the team baseline (`LENIENT_SKEW` if $\Delta \ge +0.45$, `HARSH_SKEW` if $\Delta \le -0.45$, otherwise `CALIBRATED`).
    - `scoreDistribution` across the 4 recommendation score bands.

---

## 4. Backend API & Server Entry (`server/routes/`, `server/index.js`)

- **`server/routes/api.js`**: Express router mounted at `/api/v1`:
  - `GET /health`: Health check.
  - `GET /users` & `POST /auth/session`: Lists personas and issues signed session tokens.
  - `GET /job-openings`: Returns job openings, rubric criteria with anchors, and assigned members.
  - `GET /candidates` & `POST /candidates`: Lists/filters candidates (redacting composite scores if access is denied or Blind Mode is active) and creates new candidates with initial `APPLIED` stage history.
  - `GET /candidates/:id` & `GET /candidates/:id/scorecards`: Returns full candidate detail, stage history, and interviews; strictly enforces JobOpening RBAC (`403` on `/scorecards`, redacted on `/candidates/:id`) and redacts peer scorecards when `blindModeActive` is `true`.
  - `PATCH /candidates/:id` & `PATCH /candidates/:id/stage`: Updates candidate contact/resume or transitions pipeline stage transactionally while closing the old `stage_history` entry and opening a new one.
  - `GET /candidates/:id/resume`: Renders a styled HTML (or `?format=text` plain text) resume preview document.
  - `POST /candidates/:id/interviews`: Schedules a new interview round for a candidate.
  - `GET /interviews/:id`: Fetches evaluation context (candidate, rubrics, blind mode status, and peer evaluations).
  - `POST /interviews/:id/scorecard`: Validates ratings (`1`–`5`), enforces JobOpening access and duplicate-submission protection (`409`), computes weighted `overallScore` and `systemRecommendation`, inserts `scorecards` and `score_ratings` in a transaction, and returns `201 Created`.
  - `GET /analytics/hiring`: Returns analytics payload (optionally filtered by `jobOpeningId`).
- **`server/index.js`**: `createApp(db)` seeds the database, mounts `/api/v1`, serves static production assets from `dist/` with SPA fallback when built, and starts listening on `PORT` (`3001`) when run directly.

---

## 5. Frontend Core, Context & Utilities (`src/`)

- **`src/main.jsx`**: React 19 entry point rendering `<App />` and importing `src/styles/index.css`.
- **`src/App.jsx`**: Sets up `AuthProvider` and `BrowserRouter` routes:
  - `/` -> redirects to `/candidates`
  - `/candidates` -> `KanbanBoardPage`
  - `/candidates/:id` -> `KanbanBoardPage` with `CandidateDrawer` open
  - `/candidates/:id/evaluate` -> `EvaluateCandidatePage`
  - `/analytics/hiring` -> `AnalyticsPage`
- **`src/context/AuthContext.jsx`**: Loads `/api/v1/users` on startup, acquires a signed session token from `POST /api/v1/auth/session`, persists the active persona in `localStorage`, and exposes `selectPersona(userId)` for live persona switching.
- **`src/lib/api.js`**: `apiRequest(path, options)` wrapper around `fetch('/api/v1' + path)` that automatically attaches `Authorization: Bearer <token>` and `X-User-Id` headers and throws structured errors for non-2xx responses.
- **`src/lib/format.js`**: Shared frontend constants and formatters (`PIPELINE_STAGES`, `RECOMMENDATIONS`, `formatDurationSince`, `formatRecommendation`, `getRecommendationBadgeClass`, `formatRoleLabel`, `computeSystemRecommendation`).
- **`src/styles/index.css`**: Design system using CSS custom properties for typography, top bar, 6-column Kanban board, slide-out drawer animation, rubric rating cards, anchored descriptions, analytics charts, and modals.

---

## 6. Frontend Pages & Components (`src/components/`, `src/pages/`)

- **`src/components/Layout.jsx`**: Sticky navigation shell with links to Pipeline Board (`/candidates`) and Hiring Analytics (`/analytics/hiring`), plus the top-right persona switcher dropdown.
- **`src/pages/KanbanBoardPage.jsx`**: Page 1 (`/candidates`). Renders the 6 drop-zone stage columns, HTML5 drag-and-drop transitions (with accessible stage dropdown fallback), live minute-ticking stage duration timers, search/role/score filters, `+ Add Candidate` trigger, and the nested `CandidateDrawer` when `/candidates/:id` is active.
- **`src/components/AddCandidateModal.jsx`**: Modal form to create a new candidate via `POST /api/v1/candidates`.
- **`src/components/CandidateDrawer.jsx`**: Page 2 (`/candidates/:id`). Slide-out drawer with three tabs:
  - **Evaluations & Timeline**: Displays aggregated category averages, interview rounds, inline round scheduler, stage history, Blind Evaluation Mode banner, and `403` access-restricted notice when unauthorized.
  - **Resume Preview**: Embeds `/api/v1/candidates/:id/resume` inside an `<iframe>` with a full-document link.
  - **Contact & Profile**: Edits `fullName`, `email`, and `resumeText` via `PATCH /api/v1/candidates/:id`.
- **`src/pages/EvaluateCandidatePage.jsx`**: Page 3 (`/candidates/:id/evaluate`). Structured rubric sheet rendering each weighted criterion with 1–5 buttons and highlighted anchored descriptors, Strengths/Weaknesses/Notes inputs, Overall Recommendation selector with manual override detection, a sticky live Weighted Score Engine breakdown, and a Blind Evaluation Guard sidebar that unlocks peer feedback immediately upon submission.
- **`src/pages/AnalyticsPage.jsx`**: Page 4 (`/analytics/hiring`). Displays job-filtered KPI cards, pipeline conversion funnel bars, time-in-stage velocity bars with bottleneck flagging, an interviewer score range vs. team baseline chart with skew badges, and composite score band counts.

---

## 7. Automated Tests (`tests/`)

- **`tests/api.test.js`**: Uses `node:test` and `node:assert/strict` with an in-memory SQLite database (`:memory:`) to verify:
  1. Weighted scoring math and recommendation threshold boundaries.
  2. `403 Forbidden` vs. `200 OK` access control based on `JobOpening` membership.
  3. Blind Evaluation Mode locking peer scorecards before submission and unlocking them right after `POST /api/v1/interviews/:id/scorecard` returns `201`.
  4. Stage transitions (`PATCH /api/v1/candidates/:id/stage`) and analytics aggregation (`GET /api/v1/analytics/hiring`).

---

## 8. How Data Flows End-to-End

1. On page load, `AuthContext` fetches `/api/v1/users` and acquires a signed token via `POST /api/v1/auth/session`.
2. Every React request goes through `apiRequest()` (`/api/v1/...`), attaching the token and `X-User-Id` header (proxied by Vite to Express in dev, or served from the same Express origin in production).
3. Express runs `resolveRequestUser()` on `/api/v1/*`, then routes enforce `canAccessJobOpening()` and `isBlindModeActiveForUser()` against SQLite before returning or mutating candidate/scorecard records.
4. When a scorecard is submitted, `scoring.js` calculates the weighted composite score and recommendation trigger on the server, persists `scorecards` + `score_ratings` atomically, and updates what `CandidateDrawer`, `KanbanBoardPage`, and `AnalyticsPage` display.

---

## 9. Running & Testing

- **Development (API + Vite)**: `npm run dev`
- **Production Build**: `npm run build`
- **Production Server**: `npm start`
- **Run API & Scoring Tests**: `npm test`
