/**
 * Pure cosine-similarity scan over normalized int8 vectors. Shared between
 * the worker thread pool and the inline fast-path for tiny candidate subsets.
 */

/** @param {ArrayLike<number>} vector */
export const normalizeVector = (vector) => {
  let norm = 0;
  for (let i = 0; i < vector.length; i++) norm += vector[i] * vector[i];
  norm = Math.sqrt(norm) || 1;
  return Float32Array.from(vector, (x) => x / norm);
};

/**
 * @param {object} params
 * @param {Float32Array} params.query normalized query vector
 * @param {Int8Array} params.vectors packed row-major int8 embeddings
 * @param {Float32Array} params.scales per-row dequantization factor
 * @param {number} params.dims embedding dimensions
 * @param {number} params.rowCount number of active rows in vectors
 * @param {number} params.k top-k results to retain
 * @param {Int32Array | number[] | null} [params.rows] optional subset of row indices
 * @returns {{ row: number, score: number }[]} best first
 */
export const scanVectors = ({
  query,
  vectors,
  scales,
  dims,
  rowCount,
  k,
  rows = null,
}) => {
  if (!rowCount || !dims || k <= 0) return [];
  const n = rows ? rows.length : rowCount;
  if (!n) return [];

  /** @type {{ row: number, score: number }[]} */
  const best = [];
  for (let j = 0; j < n; j++) {
    const row = rows ? rows[j] : j;
    if (row < 0 || row >= rowCount) continue;
    const offset = row * dims;
    let dot = 0;
    for (let i = 0; i < dims; i++) dot += query[i] * vectors[offset + i];
    const score = dot * scales[row];
    if (best.length < k) {
      best.push({ row, score });
      if (best.length === k) best.sort((a, b) => a.score - b.score);
    } else if (score > best[0].score) {
      let i = 1;
      while (i < k && best[i].score < score) {
        best[i - 1] = best[i];
        i++;
      }
      best[i - 1] = { row, score };
    }
  }

  return best.sort((a, b) => b.score - a.score);
};
