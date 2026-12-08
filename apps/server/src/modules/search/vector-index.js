import os from "os";
import { Worker } from "worker_threads";
import { readEmbeddingInto } from "./embedding-codec.js";
import { normalizeVector, scanVectors } from "./vector-scan.js";

// Product embeddings held in a SharedArrayBuffer as normalized int8 vectors
// (1 byte per dimension), scanned off the main thread by a worker_threads pool.
// 93k products x 768 dims is about 71 MB, shared zero-copy across all workers.

const INT8_MAX = 127;
const REFRESH_INTERVAL_MS = 10 * 60 * 1000;
const MAX_DIMS = 4096;
const DEFAULT_INLINE_THRESHOLD = 500;
const WORKER_URL = new URL("./vector-search.worker.js", import.meta.url);

const defaultWorkerCount = () => {
  const cores = typeof os.availableParallelism === "function" ? os.availableParallelism() : 2;
  return Math.min(4, Math.max(1, cores - 1));
};

export class VectorIndex {
  /**
   * @param {import("./product-embedding.repository.js").ProductEmbeddingRepository} productEmbeddingRepository
   * @param {{ logger?: Pick<Console, "log" | "error">, workerCount?: number, inlineThreshold?: number }} [options]
   */
  constructor(
    productEmbeddingRepository,
    {
      logger = console,
      workerCount = defaultWorkerCount(),
      inlineThreshold = DEFAULT_INLINE_THRESHOLD,
    } = {},
  ) {
    this.repository = productEmbeddingRepository;
    this.logger = logger;
    this.workerCount = Math.max(0, workerCount);
    this.inlineThreshold = Math.max(0, inlineThreshold);
    this.dims = 0;
    this.rowCount = 0;
    /** @type {string[]} */
    this.ids = [];
    /** @type {Map<string, number>} */
    this.rowById = new Map();
    this.vectorsBuffer = new SharedArrayBuffer(0);
    this.scalesBuffer = new SharedArrayBuffer(0);
    this.vectors = new Int8Array(this.vectorsBuffer);
    // Per-row factor turning an int8 dot product back into a cosine.
    this.scales = new Float32Array(this.scalesBuffer);
    this.version = null;
    this.loading = null;
    /** @type {Array<{ worker: Worker, pending: Map<number, { resolve: Function, reject: Function }> }>} */
    this.pool = [];
    this.nextRequestId = 1;
    this.refreshTimer = null;
    this.closed = false;
  }

  isReady() {
    return this.ids.length > 0;
  }

  /** Loads every embedding; concurrent calls share one load. */
  load() {
    if (!this.loading) {
      this.loading = this.#load().finally(() => {
        this.loading = null;
      });
    }
    return this.loading;
  }

  async #load() {
    const started = Date.now();
    const version = await this.repository.latestVersion();
    const total = await this.repository.count();

    let dims = 0;
    let vectorsBuffer = new SharedArrayBuffer(0);
    let vectors = new Int8Array(vectorsBuffer);
    const scalesBuffer = new SharedArrayBuffer(total * Float32Array.BYTES_PER_ELEMENT);
    const scales = new Float32Array(scalesBuffer);
    const scratch = new Float32Array(MAX_DIMS);
    const ids = [];
    let row = 0;
    for await (const doc of this.repository.streamAll()) {
      const length = readEmbeddingInto(doc.embedding, scratch);
      if (!length || row >= total) continue;
      if (!dims) {
        dims = length;
        vectorsBuffer = new SharedArrayBuffer(total * dims);
        vectors = new Int8Array(vectorsBuffer);
      }
      if (length !== dims) continue;

      // Scale each unit vector to the full int8 range: its components are
      // small, so a fixed scale would leave most of the range unused.
      let norm = 0;
      let maxAbs = 0;
      for (let i = 0; i < dims; i++) {
        norm += scratch[i] * scratch[i];
        maxAbs = Math.max(maxAbs, Math.abs(scratch[i]));
      }
      norm = Math.sqrt(norm) || 1;
      const factor = maxAbs ? (INT8_MAX * norm) / maxAbs : 1;
      const offset = row * dims;
      for (let i = 0; i < dims; i++) vectors[offset + i] = Math.round((scratch[i] / norm) * factor);
      scales[row] = 1 / factor;
      ids.push(doc.product.toString());
      row++;
    }

    this.dims = dims;
    this.rowCount = row;
    this.vectorsBuffer = vectorsBuffer;
    this.scalesBuffer = scalesBuffer;
    this.vectors = vectors.subarray(0, row * dims);
    this.scales = scales.subarray(0, row);
    this.ids = ids;
    this.rowById = new Map(ids.map((id, i) => [id, i]));
    this.version = version;
    if (!this.closed) this.#syncWorkers();
    this.logger.log(
      `[VectorIndex] Loaded ${row} embeddings (${dims} dims, ` +
        `${Math.round(this.vectors.byteLength / 1e6)} MB, ${this.workerCount} workers) in ${Date.now() - started}ms.`,
    );
  }

  /** Reloads a loaded index if embeddings changed since the last load. */
  async refreshIfStale() {
    if (!this.isReady() || this.closed) return;
    try {
      const version = await this.repository.latestVersion();
      if (version !== this.version) await this.load();
    } catch (err) {
      this.logger.error(`[VectorIndex] Refresh failed: ${err.message}`);
    }
  }

  startAutoRefresh(intervalMs = REFRESH_INTERVAL_MS) {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    this.refreshTimer = setInterval(() => this.refreshIfStale(), intervalMs);
    this.refreshTimer.unref?.();
  }

  #indexPayload() {
    return {
      type: "index",
      vectorsBuffer: this.vectorsBuffer,
      scalesBuffer: this.scalesBuffer,
      dims: this.dims,
      rowCount: this.rowCount,
    };
  }

  #syncWorkers() {
    const payload = this.#indexPayload();
    for (const slot of this.pool) {
      slot.worker.postMessage(payload);
    }
  }

  #spawnWorker() {
    const worker = new Worker(WORKER_URL);
    worker.unref();
    /** @type {Map<number, { resolve: Function, reject: Function }>} */
    const pending = new Map();
    const slot = { worker, pending };

    worker.on("message", ({ id, hits, error }) => {
      const deferred = pending.get(id);
      if (!deferred) return;
      pending.delete(id);
      if (error) {
        deferred.reject(new Error(error));
      } else {
        deferred.resolve(hits);
      }
    });

    const failAll = (err) => {
      const idx = this.pool.indexOf(slot);
      if (idx !== -1) this.pool.splice(idx, 1);
      for (const deferred of pending.values()) deferred.reject(err);
      pending.clear();
    };

    worker.on("error", (err) => {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`[VectorIndex] Worker error: ${message}`);
      failAll(err);
    });

    worker.on("exit", (code) => {
      failAll(new Error(`Vector worker exited with code ${code}`));
    });

    worker.postMessage(this.#indexPayload());
    this.pool.push(slot);
    return slot;
  }

  #pickWorker() {
    if (this.pool.length < this.workerCount) {
      return this.#spawnWorker();
    }
    let chosen = this.pool[0];
    for (let i = 1; i < this.pool.length; i++) {
      if (this.pool[i].pending.size < chosen.pending.size) {
        chosen = this.pool[i];
      }
    }
    return chosen;
  }

  /**
   * @param {number[]} queryVector
   * @param {{ k?: number, productIds?: Iterable<unknown> | null }} [options]
   *   productIds limits the search to those products (e.g. one market's catalogue).
   * @returns {Promise<{ productId: string, score: number }[]>} best first, cosine similarity
   */
  async search(queryVector, { k = 100, productIds = null } = {}) {
    if (!this.isReady() || queryVector.length !== this.dims || k <= 0) return [];

    const query = normalizeVector(queryVector);
    const idsSnapshot = this.ids;

    /** @type {Int32Array | null} */
    let rows = null;
    if (productIds) {
      const seen = new Set();
      const matched = [];
      for (const id of productIds) {
        const r = this.rowById.get(String(id));
        if (r !== undefined && !seen.has(r)) {
          seen.add(r);
          matched.push(r);
        }
      }
      if (!matched.length) return [];
      rows = Int32Array.from(matched);
    }

    const n = rows ? rows.length : this.rowCount;
    if (this.closed || this.workerCount === 0 || n <= this.inlineThreshold) {
      const hits = scanVectors({
        query,
        vectors: this.vectors,
        scales: this.scales,
        dims: this.dims,
        rowCount: this.rowCount,
        k,
        rows,
      });
      return hits.map(({ row, score }) => ({ productId: idsSnapshot[row], score }));
    }

    const slot = this.#pickWorker();
    const id = this.nextRequestId++;
    /** @type {ArrayBuffer[]} */
    const transferList = [];
    if (query.buffer instanceof ArrayBuffer) transferList.push(query.buffer);
    if (rows && rows.buffer instanceof ArrayBuffer) transferList.push(rows.buffer);
    const hits = await new Promise((resolve, reject) => {
      slot.pending.set(id, { resolve, reject });
      try {
        slot.worker.postMessage({ type: "search", id, query, k, rows }, transferList);
      } catch (err) {
        slot.pending.delete(id);
        reject(err);
      }
    });

    return hits.map(({ row, score }) => ({ productId: idsSnapshot[row], score }));
  }

  async close() {
    this.closed = true;
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    const slots = this.pool.splice(0);
    const closeErr = new Error("VectorIndex closed");
    for (const slot of slots) {
      for (const deferred of slot.pending.values()) deferred.reject(closeErr);
      slot.pending.clear();
    }
    await Promise.all(slots.map((slot) => slot.worker.terminate()));
  }
}
