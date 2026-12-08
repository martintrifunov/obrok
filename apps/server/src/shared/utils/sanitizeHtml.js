const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "ul",
  "ol",
  "li",
  "blockquote",
  "code",
  "pre",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "a",
]);

const VOID_TAGS = new Set(["br", "hr"]);

const STRIP_CONTENT_TAGS =
  /<\s*(script|style|iframe|object|embed|svg|math|noscript|template)\b[^>]*>[\s\S]*?<\s*\/\s*\1\b[^>]*>/gi;

const HTML_COMMENTS = /<!--[\s\S]*?-->/g;

const safeFromCodePoint = (cp) => {
  if (!Number.isInteger(cp) || cp <= 0 || cp > 0x10ffff) return "";
  return String.fromCodePoint(cp);
};

const decodeBasicEntities = (value) =>
  value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) =>
      safeFromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);?/g, (_, dec) => safeFromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");

const escapeAttr = (value) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/**
 * Extracts the `href` attribute value by tokenizing attribute name/value pairs,
 * preventing smuggling inside other attributes like `title="href=..."`.
 * @param {string} attrs
 * @returns {string | null}
 */
const extractSafeHref = (attrs) => {
  const attrPattern =
    /([a-z0-9:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gi;
  let raw = null;
  for (const match of attrs.matchAll(attrPattern)) {
    if (match[1].toLowerCase() === "href") {
      raw = match[2] ?? match[3] ?? match[4] ?? "";
      break;
    }
  }
  if (!raw) return null;

  // Decode entities and strip control characters / whitespace before checking scheme.
  // eslint-disable-next-line no-control-regex
  const decoded = decodeBasicEntities(raw).replace(/[\u0000-\u001F\u007F\s]+/g, "");
  try {
    const parsed = new URL(decoded);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
};

/**
 * Sanitizes rich-text HTML (from Tiptap StarterKit) using a strict tag and
 * attribute allowlist. Any leftover or unclosed angle brackets are escaped so
 * malformed markup cannot reassemble into active HTML in a browser parser.
 * @param {string | undefined} html
 * @returns {string | undefined}
 */
export const sanitizeRichTextHtml = (html) => {
  if (typeof html !== "string") return html;

  // Strip NUL bytes (reserved for placeholder tokens), comments, and dangerous tag blocks.
  let cleaned = html.replace(/\0/g, "");
  let prev;
  do {
    prev = cleaned;
    cleaned = cleaned.replace(HTML_COMMENTS, "").replace(STRIP_CONTENT_TAGS, "");
  } while (cleaned !== prev);

  const preservedTags = [];
  const tokenized = cleaned.replace(
    /<\s*(\/?)\s*([a-z0-9-]+)([^<>]*)>/gi,
    (_full, slash, rawTag, attrs) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return "";

      let safeTag;
      if (slash) {
        if (VOID_TAGS.has(tag)) return "";
        safeTag = `</${tag}>`;
      } else if (tag === "a") {
        const href = extractSafeHref(attrs);
        safeTag = href
          ? `<a href="${escapeAttr(href)}" rel="noopener noreferrer">`
          : "<a>";
      } else {
        safeTag = `<${tag}>`;
      }

      const idx = preservedTags.push(safeTag) - 1;
      return `\0${idx}\0`;
    },
  );

  // Escape any remaining unclosed/malformed tags before restoring allowlisted ones.
  const escaped = tokenized.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return escaped.replace(/\0(\d+)\0/g, (_, idx) => preservedTags[Number(idx)]);
};
