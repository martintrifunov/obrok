---
title: Architecture Decision Records
---

# Architecture Decision Records

## Public Summary

The major architectural decisions in Obrok, with the reason for each and what it costs. Where the patterns live in the code is listed in the [Pattern Catalog](/patterns/catalog).

## Internal Details

### ADR-001: Layered Express Architecture

- Status: Accepted
- Context: Feature growth required clear responsibility boundaries.
- Decision: Each module in `apps/server/src/modules/` is split into routes, controller, service, repository and model, wired together in `apps/server/src/container.js`.
- Consequences: Easier to test and read, at the cost of some boilerplate per module.

### ADR-002: Feature-Based Frontend Structure

- Status: Accepted
- Context: Dashboard and map functionality grew into many domains.
- Decision: Organize `apps/client/src/features/` by feature, each with its own `hooks`, `pages` and `components` as needed.
- Consequences: Clear ownership and navigation, with a risk of duplicated helpers across features.

### ADR-003: Self-Hosted Dual-Profile OSRM Routing

- Status: Accepted
- Context: Routing to markets is needed without paying a third-party service per request, and pedestrians must not be routed along car-only roads.
- Decision: Run two OSRM (`osrm/osrm-backend`, MLD algorithm) containers on preprocessed OpenStreetMap data for North Macedonia built by `init-route-data.sh` — `obrok_osrm` (`car.lua`, port 5001) and `obrok_osrm_foot` (`foot.lua`, port 5002). Nginx routes `/route/v1/foot/` to the foot engine and `/route/` to the car engine.
- Consequences: Accurate walking and driving directions with no per-request cost, at the expense of building and hosting two small country graphs (~50 MB each) and dropping the unbacked cycling mode until a third profile is justified.

### ADR-004: Docker Compose For Dev And Prod

- Status: Accepted
- Context: Environments must be reproducible for onboarding and deployment.
- Decision: Maintain `docker-compose.dev.yml` and `docker-compose.prod.yml`.
- Consequences: Reproducible setups, but production is limited to a single host.

### ADR-005: Feature Flags For AI Search

- Status: Accepted
- Context: AI and embedding features cost money per call and behave less predictably.
- Decision: Gate them with the `ai-search` and `smart-search` flags, seeded as disabled and checked in both backend and frontend.
- Consequences: Safer rollout, but stale flags must be removed deliberately.

### ADR-006: Replace Axios With Native Fetch

- Status: Accepted
- Context: Axios added a dependency for functionality now available natively. Its interceptor pattern tied auth retry logic to a mutable shared instance, causing re-render issues.
- Decision: Replace axios with a thin wrapper in `apps/client/src/api/fetch.js` (`fetchPublic`, `fetchPrivate`) that reads auth state through Zustand's `getState()` and handles the `401` refresh and retry itself.
- Consequences: One dependency fewer, auth retry decoupled from the React lifecycle, and direct use with TanStack Query. Errors are a custom `HttpError` instead of `AxiosError`.

### ADR-007: Crash On Fatal Errors And Let Docker Restart The API

- Status: Accepted
- Context: A failed startup step used to leave the process alive but never listening, and a global `unhandledRejection` handler only logged errors. In both cases Docker saw a running container and never restarted it.
- Decision: `apps/server/src/server.js` exits with code 1 when startup fails and registers no `unhandledRejection` handler, so Node's default crash applies. `restart: always` in both compose files restarts the container.
- Consequences: The API recovers from transient failures without manual action. A persistent fault becomes a visible restart loop (see [Runbooks](/deployment/runbooks#api-keeps-restarting)).

### ADR-008: Refuse Other Origins Before Routing

- Status: Accepted
- Context: Refresh and logout use cookies. A page on another origin could trigger these routes even though CORS stops it from reading the response.
- Decision: `apps/server/src/config/corsOptions.js` allows requests with no `Origin` header or with `Origin` equal to `CLIENT_ORIGIN`, and fails every other one with a `403` (`Origin not allowed.`) before any route runs.
- Consequences: Cross-origin requests cannot cause side effects. `CLIENT_ORIGIN` must match the client's exact origin in every environment, or the app's own requests are refused.

### ADR-009: In-Memory Vector Index On `worker_threads` + `SharedArrayBuffer`

- Status: Accepted
- Context: Brute-force scanning ~93,000 × 768 int8 vectors (~71 MB) delivers 100% exact recall without operating a standalone vector database, but running the scan synchronously on Express's main thread blocks the event loop under concurrent traffic.
- Decision: Store the int8 vectors and per-row scales in `SharedArrayBuffer`s inside `VectorIndex` and execute scans inside a lazy `worker_threads` pool (`vector-search.worker.js`, sharing `vector-scan.js`). Small indexes (`<= 500` vectors) scan inline to avoid worker messaging overhead.
- Consequences: Zero extra infrastructure, zero-copy memory sharing across worker threads, and a non-blocking Express event loop. If the catalog grows ~10× (e.g., multi-country expansion), an ANN index such as HNSW will be needed.

### ADR-010: Separate Scraper Worker Container And Delta Price History

- Status: Accepted
- Context: Running headless Chromium inside `obrok_api` meant a Chromium memory spike could crash live API traffic, and storing full twice-weekly price snapshots for every SKU would bloat MongoDB storage.
- Decision: Move the scheduled Puppeteer scraper into its own container (`obrok_scraper`, built from `apps/server/Dockerfile.scraper`, capped at `1536m` RAM) while removing Chromium from `Dockerfile.prod`. Record price history in `price_history` only when a price is new or changes (`PriceHistoryRepository.recordDeltas`), and classify recent drops into real vs. suspicious discounts (`summarizePriceHistory`).
- Consequences: Production API availability is isolated from scraper failures and image size drops significantly; delta storage keeps `price_history` compact while supporting trend charts and discount validation.

## Source Anchors

| Path | Relevance |
| --- | --- |
| `apps/server/src/container.js` | ADR-001 wiring |
| `apps/client/src/features/` | ADR-002 structure |
| `init-route-data.sh`, `docker-compose.prod.yml` | ADR-003, ADR-004 |
| `apps/server/src/infrastructure/database/seed-feature-flags.js` | ADR-005 default flags |
| `apps/client/src/api/fetch.js` | ADR-006 |
| `apps/server/src/server.js` | ADR-007 |
| `apps/server/src/config/corsOptions.js` | ADR-008 |
| `apps/server/src/modules/search/vector-index.js`, `vector-search.worker.js` | ADR-009 |
| `apps/server/src/scraper-worker.js`, `apps/server/Dockerfile.scraper`, `apps/server/src/modules/product/price-history.repository.js` | ADR-010 |

## Risks and Trade-offs

- Records are written after the fact and have no dates. Add new decisions here when they are made, in the same change.
