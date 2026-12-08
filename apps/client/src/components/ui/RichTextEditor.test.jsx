import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import RichTextEditor from "./RichTextEditor";

const toolbarButton = (value) =>
  document.querySelector(`button[value="${value}"]`);

afterEach(() => vi.restoreAllMocks());

describe("RichTextEditor", () => {
  it("renders underline and link marks from the saved HTML", async () => {
    renderWithProviders(
      <RichTextEditor
        value='<p><u>under</u> <a href="https://obrok.net">site</a></p>'
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByText("under")).toHaveProperty("tagName", "U");
    expect(screen.getByText("site").closest("a")).toHaveAttribute(
      "href",
      "https://obrok.net",
    );
  });

  it("doesn't report a change when the value prop loads new content", async () => {
    const onChange = vi.fn();
    const { rerender } = renderWithProviders(
      <RichTextEditor value="" onChange={onChange} />,
    );

    rerender(<RichTextEditor value="<p>loaded</p>" onChange={onChange} />);

    expect(await screen.findByText("loaded")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("marks a toolbar button active after it is used", async () => {
    renderWithProviders(<RichTextEditor value="<p>text</p>" onChange={vi.fn()} />);
    await screen.findByText("text");

    expect(toolbarButton("bold")).toHaveAttribute("aria-pressed", "false");
    toolbarButton("bold").click();

    await waitFor(() =>
      expect(toolbarButton("bold")).toHaveAttribute("aria-pressed", "true"),
    );
  });

  it("refuses links that aren't http or https", async () => {
    vi.spyOn(window, "prompt").mockReturnValue("javascript:alert(1)");
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const onChange = vi.fn();
    renderWithProviders(<RichTextEditor value="<p>text</p>" onChange={onChange} />);
    await screen.findByText("text");

    toolbarButton("link").click();

    expect(alert).toHaveBeenCalled();
    expect(document.querySelector("a")).toBeNull();
  });
});
