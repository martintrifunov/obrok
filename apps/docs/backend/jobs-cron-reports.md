---
title: Jobs, Cron, And Reports
---

# Jobs, Cron, And Reports

## Public Summary

Background work is split between two processes: the dedicated scraper worker (`src/scraper-worker.js`, `obrok_scraper` container) runs the Puppeteer scrape-and-embed cron, while the API process (`src/server.js`) runs the lightweight daily analytics cleanup cron, startup maintenance tasks, and on-demand CSV report jobs.

## Internal Details

### Scheduled Jobs

Both use `APP_TIME_ZONE` (`Europe/Skopje`) and are stopped on graceful shutdown.

| Job | Process | Cron | Schedule | What it does |
|-----|---------|------|----------|--------------|
| Scraper | `obrok_scraper` (`scraper-worker.js`; or API if `ENABLE_EMBEDDED_SCRAPER=true`) | `0 3 * * 1,4` | 03:00 Monday and Thursday | Runs every registered scraper in sequence (one failing market does not stop the rest), records price-change deltas in `price_history`, then syncs product embeddings (skipped if `ai-search` is off or no embedding service is configured). The API's vector index auto-refresh picks up new embeddings within 10 minutes. See [Scraper](/backend/modules/scraper) and [Search](/backend/modules/search). |
| Analytics cleanup | `obrok_api` (`server.js`) | `30 2 * * *` | 02:30 daily | Archives old months into monthly aggregates, then deletes old raw events and visitor sessions. Retention from `ANALYTICS_RAW_RETENTION_DAYS` (default 90). See [Analytics](/backend/modules/analytics). |

### Startup Tasks

Run once in `start()` before the crons are scheduled (see [Backend Overview](/backend/overview)):

- `scraperService.backfillLegacyPriceRows()` and `scraperService.sweepOrphanProducts()`.
- `reportService.abortInterruptedJobs()`: report jobs still `PENDING` or `PROCESSING` from a previous run become `ABORTED`.
- `reportService.cleanupStaleReports()`: deletes `report-*.csv` files older than 24 hours.

### Report Jobs

Admins create a report with `POST /api/reports`. The API answers 202 at once and builds the CSV in the background; the client polls the status every 2 seconds and downloads the file when it is `COMPLETED`. Endpoints, states, timeout and file handling are in the [Report Module](/backend/modules/report).

## Source Anchors

| Path | Relevance |
|------|-----------|
| `apps/server/src/modules/scraper/scraper.cron.js` | Scraper schedule |
| `apps/server/src/modules/analytics/analytics.cron.js` | Analytics cleanup schedule and retention env var |
| `apps/server/src/shared/utils/calendarDate.js` | `APP_TIME_ZONE` |
| `apps/server/src/server.js` | API startup tasks, analytics cron start and stop |
| `apps/server/src/scraper-worker.js` | Standalone scraper worker process |
| `apps/server/src/modules/report/report.service.js` | Report job processing |

## Risks and Trade-offs

- Isolating the Puppeteer scraper into `obrok_scraper` (`mem_limit: 1536m`) protects live API traffic from Chromium memory spikes; the API image itself has no Chromium installed.
- A missed run (process down at 03:00) is not retried; the next run happens at the next scheduled time.
- Report jobs run as in-process promises. A restart interrupts them; startup marks them `ABORTED` instead of resuming them.
