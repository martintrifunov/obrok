const FORMULA_PREFIX = /^[ \t\r\n]*[=+\-@]|^[\t\r]/;

/**
 * Neutralizes CSV formula injection (CWE-1236) by prefixing cells that
 * spreadsheets would otherwise interpret as formulas with a single quote.
 * @param {unknown} value
 * @returns {string}
 */
export const sanitizeCsvCell = (value) => {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (FORMULA_PREFIX.test(str)) {
    return `'${str}`;
  }
  return str;
};
