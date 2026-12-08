# TripSplit

Collaborative group trip planner: multi-stop routes, shared expenses with late-joiner rules, live balances and a minimised end-of-trip settlement.
Built for the GDG IIT Patna × Hack2Skill "TripSplit" problem statement.

**Live demo:** _add your Vercel URL here_ · **Repo:** https://github.com/simplejaat5-blip/TripSplit

## Screenshots
| Home | Overview | Route |
|---|---|---|
| ![](docs/screenshots/home.png) | ![](docs/screenshots/overview.png) | ![](docs/screenshots/route.png) |

| Expenses | Balances | Summary |
|---|---|---|
| ![](docs/screenshots/expenses.png) | ![](docs/screenshots/balances.png) | ![](docs/screenshots/summary.png) |

Mobile: ![](docs/screenshots/mobile-overview.png)

## Features (all work on the deployed site)
**Core**
- Create a trip (name, origin, destination, dates, currency); invite by link or join code; join time recorded.
- Roles: Admin and Member. Admins mark people as left/rejoined, edit join/leave times, add guests, promote/demote, close/reopen the trip. A trip always keeps at least one active admin.
- Multi-stop route: any number of stops, insert a stop anywhere (including mid-route), edit, remove, reorder, per-leg travel mode (car/cab, bus, train, flight, bike, walking), arrival time, stay duration, notes.
- Expenses: title, amount, category, date/time, one payer, split among chosen people; Equal and Exact splits; pre-booked fixed costs; edit/delete.
- Late-joiner / early-leaver rule enforced in the UI **and** on the server.
- Exact rounding: shares always add up to the total, in integer paise/cents.
- Live balances, per-person paid vs consumed.
- Summary (close trip): total cost, per-person spend, category donut, day-wise chart, paid vs consumed, settlement plan.
- Multi-user sync: Supabase realtime with 20 s polling fallback; all writes are atomic server-side.

**Extras**
- Exact debt minimisation (provably minimal number of payments, see below) and a "N → M payments" comparison.
- Approx. travel time/distance per leg and weather per stop (free Open-Meteo, no key; silently skipped if it fails).
- Schematic route map + "Open in Google Maps" link.
- Pre-filled **Rajasthan demo trip** (the sample scenario) in one click.
- CSV export (formula-injection safe), copy/WhatsApp share of settlement, print/PDF of the report.
- Demo mode with no backend: data in localStorage, cross-tab sync, "View as" switcher to test roles.

## Tech stack
React 18 · Vite · React Router (hash routing) · Supabase (Postgres, RLS, RPC, Realtime, anonymous auth) · hand-written CSS design system · SVG charts · lucide-react. No LLM is used; all money logic is deterministic code.

## Run locally
```bash
npm install
cp .env.example .env     # optional; leave empty for local demo mode
npm run dev
npm test                 # unit tests for split/settlement/eligibility logic
```
Without Supabase keys the app runs in **local demo mode** (single browser).

## Supabase setup (real multi-user)
1. Create a project at supabase.com.
2. **Authentication → Sign In / Providers → enable "Allow anonymous sign-ins".** (Each browser gets a stable anonymous identity; people join by code.)
3. SQL Editor → run **`supabase/migrations/001_initial_schema.sql`** (one file; creates tables, RLS, RPCs, realtime).
4. Project Settings → API: copy the URL and anon key into `.env` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
5. Never use the service-role key in the browser.

## Deploy (Vercel)
Import the GitHub repo → Framework: Vite → add the two env vars → Deploy. Hash routing means invite links (`/#/join/CODE`) work with no rewrites. Open the site, click **Load the Rajasthan demo trip** to check it works, and keep it live until evaluation ends.

## How the logic works
- **Money**: integer minor units everywhere (`src/utils/money.js`). Equal split gives each person `floor(total/n)` and hands leftover paise one at a time in stable member-id order, so shares sum exactly (₹100/3 → 33.34, 33.33, 33.33). Exact split must sum to the total or it is rejected.
- **Late joiners / leavers** (`src/utils/tripRules.js`): a member is charged by default only if the expense timestamp is within `[joinedAt, leftAt]`. Admins (or a pre-booked fixed cost) may explicitly include someone outside that window; those shares are flagged. The SQL function `save_expense` re-checks this, so it can't be bypassed from the client.
- **Balances**: `paid − own share`. A payer who is in the split is not charged against themselves.
- **Settlement** (`src/utils/settlement.js`): only net balances matter, so circular debts (A→B→C→A) vanish. People are partitioned into the maximum number of independent zero-sum groups (bitmask DP, up to 18 people with non-zero balance, greedy beyond); a group of k people needs exactly k−1 payments, so total payments = people − groups, which is the minimum possible.
- **Concurrency**: expenses, stop insert/remove/reorder, join and leave are Postgres functions that run in one transaction and lock the trip row; the UI refetches after every write and on realtime events, so simultaneous editors never corrupt data (last write wins on the same field).

## Edge cases (Section 5) → where handled
| Scenario | Handling |
|---|---|
| Joins mid-trip | Not in default split; admin/fixed cost can include |
| Leaves early | Not charged after `left_at` |
| Subset split | Only chosen people get shares |
| Payer in split | Net = paid − share |
| Uneven amounts | Remainder distribution, tests fuzz 2000 cases |
| Circular debts | Net balances + minimal partition |
| Concurrent edits | Atomic RPCs + refetch |
| Stop inserted mid-route | `add_stop` shifts positions in a transaction |
| Mode changed | Saved on the leg's origin stop, visible to all |

## Troubleshooting
- **"Demo mode" banner on the live site**: the Supabase env vars are missing. In Vercel add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then **Redeploy** (Vite reads them at build time).
- **"Anonymous sign-ins are disabled"**: Supabase → Authentication → Sign In / Providers → enable Anonymous.
- **A friend doesn't appear in People**: they must press *Join trip* after entering their name, and must use a different browser/device (tabs of one browser share one identity). Check the `trip_members` table in Supabase.
- **Changes show late**: realtime may be off; the app polls every 20 s, so wait or refresh.

## Known limitations
- Identity is an anonymous per-browser session: clearing site data loses access (rejoin with the code). Add email/OAuth sign-in for production.
- Invite codes are short; treat them as shared secrets.
- Travel estimates are straight-line approximations.
- Currencies are assumed to have 2 decimals.

## Project structure
```
src/components  layout, modals, charts, settlement plan
src/context     session, toast, per-trip state
src/pages       Home, Join, Overview, Route, Expenses, Balances, Summary, People
src/services    supabaseBackend, localBackend, geo
src/utils       money, split, rules, settlement, analytics (+ __tests__)
supabase/migrations/001_initial_schema.sql
```
Starter boilerplate (Vite/React skeleton) was provided; all logic and UI were extended during the event.
