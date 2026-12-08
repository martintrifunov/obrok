import "dotenv/config";
import mongoose from "mongoose";
import { startScraperCron } from "./modules/scraper/scraper.cron.js";
import { seedFeatureFlags } from "./infrastructure/database/seed-feature-flags.js";
import {
  scraperService,
  embeddingService,
  productEmbeddingRepository,
  featureFlagService,
} from "./container.js";

const SHUTDOWN_TIMEOUT_MS = 8000;

const registerShutdown = (cronTask) => {
  let shuttingDown = false;

  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[ScraperWorker] ${signal} received, shutting down...`);

    cronTask.stop();
    setTimeout(() => {
      console.error("[ScraperWorker] Graceful shutdown timed out, forcing exit.");
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS).unref();

    await mongoose.disconnect();
    process.exit(0);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
};

const start = async () => {
  if (!process.env.DATABASE_URI?.trim()) {
    throw new Error("DATABASE_URI must be set.");
  }

  mongoose.set("sanitizeFilter", true);
  await mongoose.connect(process.env.DATABASE_URI);
  console.log("[ScraperWorker] Connected to MongoDB");

  // Chain image seeding stays in the API container (which owns /uploads);
  // feature flag seeding is an atomic upsert safe for concurrent startup.
  await seedFeatureFlags();
  await scraperService.backfillLegacyPriceRows();
  await scraperService.sweepOrphanProducts();

  // The API reloads its VectorIndex automatically via startAutoRefresh polling.
  const cronTask = startScraperCron(
    scraperService,
    embeddingService,
    productEmbeddingRepository,
    featureFlagService,
  );
  registerShutdown(cronTask);
};

start().catch((err) => {
  console.error("[ScraperWorker] Startup failed:", err);
  process.exit(1);
});
