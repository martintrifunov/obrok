import { parentPort } from "worker_threads";
import { scanVectors } from "./vector-scan.js";

/** @type {Int8Array} */
let vectors = new Int8Array(0);
/** @type {Float32Array} */
let scales = new Float32Array(0);
let dims = 0;
let rowCount = 0;

parentPort?.on("message", (msg) => {
  if (msg.type === "index") {
    vectors = new Int8Array(msg.vectorsBuffer);
    scales = new Float32Array(msg.scalesBuffer);
    dims = msg.dims;
    rowCount = msg.rowCount;
    return;
  }

  if (msg.type === "search") {
    try {
      const hits = scanVectors({
        query: msg.query,
        vectors,
        scales,
        dims,
        rowCount,
        k: msg.k,
        rows: msg.rows,
      });
      parentPort?.postMessage({ id: msg.id, hits });
    } catch (err) {
      parentPort?.postMessage({
        id: msg.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
});
