# services

`store.js` picks the data backend. Both adapters expose the same async API
(`listTrips`, `getTrip`, `createTrip`, `joinTrip`, `saveExpense`, `addStop`, `reorderStops`, `subscribe`, ...).

- `supabaseBackend.js` – production: Supabase (Postgres + RLS + RPCs + realtime), anonymous auth.
- `localBackend.js` – no keys needed: localStorage with cross-tab sync, for demos and development.
- `geo.js` – optional free Open-Meteo geocoding/weather; failures never break the app.
