import { describe, it, expect } from "vitest";
import { sanitizeRichTextHtml } from "./sanitizeHtml.js";

describe("sanitizeRichTextHtml", () => {
  it("keeps safe Tiptap formatting and https links", () => {
    const input =
      '<p><strong>Fresh</strong> <em>milk</em> <u>1L</u> <a href="https://obrok.net/p?a=1&b=2" target="_blank">link</a></p>';
    expect(sanitizeRichTextHtml(input)).toBe(
      '<p><strong>Fresh</strong> <em>milk</em> <u>1L</u> <a href="https://obrok.net/p?a=1&amp;b=2" rel="noopener noreferrer">link</a></p>',
    );
  });

  it("strips script, iframe, svg, and event handlers", () => {
    const input =
      '<p onclick="alert(1)">Hi</p><script>alert(1)</script><img src=x onerror=alert(1)><svg onload=alert(1)><path/></svg><iframe src="https://evil.test"></iframe>';
    expect(sanitizeRichTextHtml(input)).toBe("<p>Hi</p>");
  });

  it("strips javascript:, data:, and entity-encoded unsafe hrefs", () => {
    expect(
      sanitizeRichTextHtml('<a href="javascript:alert(1)">x</a>'),
    ).toBe("<a>x</a>");
    expect(
      sanitizeRichTextHtml('<a href="&#106;avascript:alert(1)">x</a>'),
    ).toBe("<a>x</a>");
    expect(
      sanitizeRichTextHtml('<a href="data:text/html,<script>alert(1)</script>">x</a>'),
    ).toBe("<a>x</a>");
  });

  it("does not allow href smuggling inside other attributes", () => {
    expect(
      sanitizeRichTextHtml(
        '<a title="href=https://obrok.net" href="javascript:alert(1)">x</a>',
      ),
    ).toBe("<a>x</a>");
  });

  it("escapes unclosed/malformed tags so they cannot reassemble into HTML", () => {
    expect(
      sanitizeRichTextHtml("<img src=x onerror=alert(1) <p>hello</p>"),
    ).toBe("&lt;img src=x onerror=alert(1) <p>hello</p>");
  });

  it("ignores out-of-range numeric HTML entities without throwing", () => {
    expect(
      sanitizeRichTextHtml('<a href="&#xFFFFFFFF;javascript:alert(1)">x</a>'),
    ).toBe("<a>x</a>");
    expect(
      sanitizeRichTextHtml('<a href="&#999999999;https://obrok.net">x</a>'),
    ).toBe('<a href="https://obrok.net/" rel="noopener noreferrer">x</a>');
  });

  it("handles nested script tags, malformed closing tags and HTML comments", () => {
    const input =
      "<scr<script></script>ipt>alert(1)</script foo><!-- secret --><p>ok</p>";
    expect(sanitizeRichTextHtml(input)).toBe("<p>ok</p>");
  });

  it("passes through undefined unchanged", () => {
    expect(sanitizeRichTextHtml(undefined)).toBeUndefined();
  });
});
