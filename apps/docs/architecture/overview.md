---
title: System Architecture Overview
---

# System Architecture Overview

## Public Summary

Obrok runs as a small Docker Compose stack: Nginx serves the React client and the docs and proxies to an Express API and to two OSRM containers (car and walking); the API stores everything in MongoDB, serves search from a shared-memory `worker_threads` vector index, and runs the analytics cron; a separate scraper worker container runs headless Chromium on schedule and writes prices, price history, and embeddings to MongoDB. The main flows through this shape are in [Data And Request Flows](/architecture/flows).

## Internal Details

### Runtime Topology (production)

```mermaid
flowchart LR
  User["Browser"] --> Nginx["Nginx (obrok_nginx): client build, docs, TLS"]
  Nginx -- "/api/, /uploads/" --> API["Express API (obrok_api)"]
  Nginx -- "/route/v1/foot/" --> OSRMFoot["OSRM Foot (obrok_osrm_foot)"]
  Nginx -- "/route/" --> OSRM["OSRM Car (obrok_osrm)"]
  API --> Mongo[("MongoDB 8 (obrok_db)")]
  API --> Uploads["Uploads volume"]
  API --> Gemini["Gemini API"]
  Scraper["Scraper Worker (obrok_scraper)"] --> Mongo
  Scraper --> Gemini
  Scraper --> Nominatim["Nominatim"]
  Scraper --> Chains["Chain websites (Puppeteer)"]
  Certbot["Certbot"] -- certificates --> Nginx
```

- The Nginx image is built from `apps/client`, so the client's static build is served by Nginx itself (SPA fallback to `index.html`). The docs build (`apps/docs/.vitepress/dist`) is mounted and served on `docs.obrok.net` with `$uri.html` routing; see [docs.obrok.net](/deployment/docs-obrok-net).
- Certbot renews certificates every 12 hours, and Nginx reloads every 12 hours to pick them up.
- The API process runs the analytics cron and hosts the in-memory vector index in a `SharedArrayBuffer` scanned off the main thread by a `worker_threads` pool. It ships without Chromium.
- The dedicated scraper worker (`obrok_scraper`, built from `Dockerfile.scraper` with a `1536m` memory limit) runs the twice-weekly Puppeteer cron (03:00 Skopje time, Monday and Thursday), records price-change deltas, and syncs embeddings. The API reloads its vector index automatically when the embedding version changes (checked every 10 minutes).
- In development there is no Nginx: the client (Vite, port 3500), docs (5173), API (5000), OSRM car (5001), OSRM foot (5002), and MongoDB run as separate containers, and the browser calls OSRM directly.

### Backend Layering

```mermaid
flowchart TD
  Middleware["Middleware: helmet, CORS (403 for other origins), body parsers, cookies, visitor tracking"] --> Router["Routes under /api"]
  Router --> Controller["Controllers"]
  Controller --> Service["Services"]
  Service --> Repository["Repositories"]
  Repository --> Model["Mongoose models"]
```

Routes add per-route middleware (auth, rate limits, zod validation). `container.js` wires every controller, service and repository; `server.js` connects to MongoDB, runs seeds and cleanup, starts the crons, listens, then prepares the vector index in the background.

### Frontend Layering

```mermaid
flowchart TD
  Entry["entry.jsx"] --> Providers["QueryClientProvider, ThemeProvider, ConsentGate, BrowserRouter"]
  Providers --> Router["App.jsx: routes and guards"]
  Router --> FeatureUI["Feature pages"]
  FeatureUI --> DataHooks["React Query hooks"]
  FeatureUI --> Stores["Zustand stores: auth, feature flags, theme"]
  DataHooks --> API["fetch layer (api/fetch.js)"]
```

## Source Anchors

| Path | Relevance |
|------|-----------|
| `apps/server/src/app.js` | Middleware stack and route mounting |
| `apps/server/src/config/corsOptions.js` | Origin allow-list |
| `apps/server/src/server.js` | API startup, analytics cron, vector index preparation |
| `apps/server/src/scraper-worker.js` | Dedicated scraper worker entrypoint and cron |
| `apps/server/src/container.js` | Dependency wiring |
| `apps/client/src/entry.jsx` | Provider chain |
| `apps/client/src/components/layout/App.jsx` | Route tree and guards |
| `apps/client/src/store/` | Zustand stores |
| `docker-compose.dev.yml`, `docker-compose.prod.yml` | Service topology |
| `apps/nginx/nginx.conf` | Proxying, app and docs hosting |

## Risks and Trade-offs

- The API and scraper are separate containers in production, isolating Express and the ~71 MB vector index from Chromium memory spikes. The API reloads embeddings via a 10-minute version check rather than an RPC trigger, so new embeddings can take up to 10 minutes to appear in vector search.
- Everything runs on one host: the routing graphs (`data/map/car` and `data/map/foot`) and certificates are bind mounts, the database a named volume (`obrok_db`).
- Search depends on one outside AI provider (Gemini) and new-store geocoding on the public Nominatim service; routing has no outside dependency.
