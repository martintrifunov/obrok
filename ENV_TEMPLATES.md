# Environment Variables Configuration

This project requires environment variables to be set in **two distinct locations**: the root directory (for Docker, backend, and database) and the client directory (for Vite build-time variables).

## 1. Root Directory (`/.env`)
Create a `.env` file at the root of the project. This configures the backend and database.

```env
# --- JWT Secrets ---
ACCESS_TOKEN_SECRET="your_secure_access_secret_here"
REFRESH_TOKEN_SECRET="your_secure_refresh_secret_here"

# --- Admin Initial Setup ---
ADMIN_USERNAME="admin"
ADMIN_PASSWORD="super_secure_password"

# --- MongoDB Configuration ---
# Must match the credentials below
DATABASE_URI="mongodb://admin:super_secure_password@obrok_db:27017/obrok?authSource=admin"
MONGO_INITDB_ROOT_USERNAME="admin"
MONGO_INITDB_ROOT_PASSWORD="super_secure_password"

# --- Express API Config ---
CLIENT_ORIGIN="https://obrok.net"
SERVER_ORIGIN="https://obrok.net"
PORT=5000

# --- Production only: the release whose images run (set by each deploy; edit to roll back) ---
OBROK_TAG="v2026.03.13.1"

# --- Web Scraper (optional, all have defaults) ---
# Set ENABLE_EMBEDDED_SCRAPER="true" only if running without the dedicated obrok_scraper worker
# ENABLE_EMBEDDED_SCRAPER="false"
SCRAPER_CONCURRENT_TABS=2
SCRAPER_NAV_TIMEOUT_MS=90000
SCRAPER_PROTOCOL_TIMEOUT_MS=180000
SCRAPER_PAGINATION_WAIT_TIMEOUT_MS=15000
SCRAPER_UPDATE_TEXT_WAIT_TIMEOUT_MS=12000

# --- Analytics (optional) ---
# Days of raw analytics events to keep before archiving to monthly totals (default 90)
# ANALYTICS_RAW_RETENTION_DAYS=90

# --- Puppeteer (optional, auto-detected when not set) ---
# PUPPETEER_EXECUTABLE_PATH="/usr/bin/chromium-browser"

# --- Scripts Only (optional, not needed for the app itself) ---
# Used by npm scripts run on the host (outside Docker); dev publishes MongoDB on port 6969
MONGO_URI_LOCAL="mongodb://admin:super_secure_password@localhost:6969/obrok?authSource=admin"
GOOGLE_MAPS_API_KEY="your_google_maps_api_key"

# --- AI / Embeddings (optional, enables AI search) ---
GEMINI_API_KEY="your_gemini_api_key"
```

## 2. Client Directory (`/apps/client/.env`)
Create a `.env` file inside the `apps/client` folder. These must start with `VITE_` to be exposed to the React frontend.

Only needed for development: production images are built in GitHub Actions with these production values (`docker-compose.prod.yml` build args).

```env
# For local dev, use http://localhost:5000, :5001, and :5002. For prod, Nginx routes both under /route/v1.
VITE_API_URL="https://obrok.net"
VITE_OSRM_URL="https://obrok.net/route/v1"
# Optional override when car and foot OSRM run on different ports (dev default: http://localhost:5002/route/v1)
# VITE_OSRM_FOOT_URL="http://localhost:5002/route/v1"
VITE_DEFAULT_VISIBLE_CHAINS="Vero,Ramstore"

# Set from the release tag when the production image is built
VITE_RELEASE_VERSION="v2026.03.13.1"
```