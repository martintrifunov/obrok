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
  /<\s*(script|style|iframe|object|embed|svg|math|noscript|template)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

const HTML_COMMENTS = /<!--[\s\S]*?-->/g;

const decodeBasicEntities = (value) =>
  value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);?/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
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

const extractSafeHref = (attrs) => {
  const match = attrs.match(
    /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i,
  );
  const raw = match?.[1] ?? match?.[2] ?? match?.[3];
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
 * attribute allowlist to prevent stored XSS.
 * @param {string | undefined} html
 * @returns {string | undefined}
 */
export const sanitizeRichTextHtml = (html) => {
  if (typeof html !== "string") return html;

  // Strip comments and dangerous tag blocks repeatedly until stable (handles nested tags).
  let cleaned = html;
  let prev;
  do {
    prev = cleaned;
    cleaned = cleaned.replace(HTML_COMMENTS, "").replace(STRIP_CONTENT_TAGS, "");
  } while (cleaned !== prev);

  return cleaned.replace(
    /<\s*(\/?)\s*([a-z0-9-]+)([^<>]*)>/gi,
    (_full, slash, rawTag, attrs) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return "";

      if (slash) {
        return VOID_TAGS.has(tag) ? "" : `</${tag}>`;
      }

      if (tag === "a") {
        const href = extractSafeHref(attrs);
        return href
          ? `<a href="${escapeAttr(href)}" rel="noopener noreferrer">`
          : "<a>";
      }

      return `<${tag}>`;
    },
  );
};
