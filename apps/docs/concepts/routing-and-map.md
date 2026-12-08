---
title: Routing & Map
---

# Routing & Map

## Public Summary

The map shows every store as a pin, groups pins into clusters when there are too many to show, and draws a walking or driving route from the user to a chosen store. Routes come from two self-hosted OSRM containers (one built with `car.lua`, one with `foot.lua`) running in the project's own Docker stack, rather than a paid directions API.

## Internal Details

### Why Self-Hosted Routing

Commercial routing APIs (Google Directions, Mapbox Directions) charge per request and need an API key and an outside service for every route. OSRM runs inside the project's Docker Compose stack on one country's map data: no per-request cost, no key, and routing keeps working when the outside service the app does depend on (Gemini, for search) is down.

### How the Routing Data Is Prepared

OSRM routes over preprocessed graphs, built once, offline, by `init-route-data.sh` — one for driving (`car.lua`) and one for walking (`foot.lua`):

```mermaid
flowchart LR
    A["macedonia-latest.osm.pbf from Geofabrik"] --> B1["osrm-extract with car.lua -> partition -> customize"]
    A --> B2["osrm-extract with foot.lua -> partition -> customize"]
    B1 --> E1["data/map/car/macedonia-latest.osrm"]
    B2 --> E2["data/map/foot/macedonia-latest.osrm"]
    E1 --> F1["obrok_osrm (osrm-routed --algorithm mld :5001)"]
    E2 --> F2["obrok_osrm_foot (osrm-routed --algorithm mld :5002)"]
```

Nothing here runs per request; each `osrm-routed` container serves its finished graph.

### Separate Profiles For Walking And Driving

OSRM's road rules (pedestrian paths, one-way streets, speeds) are baked into the graph at `osrm-extract` time by the Lua profile, not chosen dynamically from the URL path. Running separate `car.lua` (`obrok_osrm`) and `foot.lua` (`obrok_osrm_foot`) containers ensures pedestrians are routed on footpaths and can walk against car one-ways, while drivers stay on drivable roads. Cycling mode was removed from the UI because there is no third `bicycle.lua` container.

### Request Flow

The browser calls OSRM directly, not through the API. In production Nginx splits traffic by profile prefix: `/route/v1/foot/` proxies to `obrok_osrm_foot:5002`, while `/route/` proxies to `obrok_osrm:5001` (so both share `VITE_OSRM_URL=https://obrok.net/route/v1`). In development (no Nginx), `VITE_OSRM_URL` defaults to `http://localhost:5001/route/v1` (car) and `VITE_OSRM_FOOT_URL` defaults to `http://localhost:5002/route/v1` (foot). Start and end go in OSRM's `longitude,latitude` order.

```mermaid
sequenceDiagram
  participant U as User
  participant M as MapPage
  participant R as RoutingEngine
  participant O as OSRM
  U->>M: Picks a store and a travel mode
  M->>R: Start and end coordinates, mode
  R->>O: GET /route/v1/{profile}/{start}#59;{end}?overview=full&geometries=geojson
  O-->>R: Route geometry (GeoJSON LineString)
  R-->>M: Styled line, map fitted to the route
```

### Rendering Hundreds of Stores

The map uses MapLibre GL through `react-map-gl`. Store pins are DOM markers, so drawing hundreds at once would be slow; `use-supercluster` (Supercluster) groups the pins inside the visible bounds into clusters until zoom 15. Clicking a cluster zooms to the level where it splits. This is a performance measure only: a cluster's position is the average of its stores, not a real place.

## Source Anchors

| Path | Relevance |
|------|-----------|
| `init-route-data.sh` | OSRM data preparation (`car.lua` and `foot.lua`) |
| `docker-compose.dev.yml`, `docker-compose.prod.yml` | `osrm` (:5001, car) and `osrm-foot` (:5002, foot) containers |
| `apps/nginx/nginx.conf` | `/route/v1/foot/` -> `obrok_osrm_foot` and `/route/` -> `obrok_osrm` |
| `apps/client/src/api/consts.js` | `OSRM_URL` and `OSRM_FOOT_URL` |
| `apps/client/src/features/map/components/RoutingEngine.jsx` | Route request, per-mode styling, fit to bounds |
| `apps/client/src/features/map/components/MarketMarkers.jsx` | Clustering settings |
| [Map Feature reference](/frontend/features/map) | Component breakdown |
| [Map And UX Flows](/frontend/map-flows) | Interaction flows |

## Risks and Trade-offs

- Cycling mode is omitted until a dedicated `bicycle.lua` graph is justified; running two graphs (`car` + `foot`) covers both real travel modes for North Macedonia with modest RAM overhead.
- Routes are only as current as the last OSM extract; road changes need a manual re-run of `init-route-data.sh`.
- Route quality depends on OSM's road graph, and the end point on Obrok's own [geocoding](/concepts/geolocation).
