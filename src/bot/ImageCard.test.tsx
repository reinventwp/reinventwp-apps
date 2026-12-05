import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import strings from "../strings";
import type { HubApp } from "../types";
import type { ChatImage } from "./chatImages";
import { FailedText, StepLines } from "./AgentSteps";
import { ImageCard, LockedImageCard } from "./ImageCard";

const agent = { tools: "", run: "/run", nonce: "n" };
const made: ChatImage = { key: "k1", src: "data:image/png;base64,iVBORw0KGgo=", kind: "made", title: "Summer header", alt: "A beach at noon" };
const blockEditorWindow = {
  wp: {
    data: { select: (store: string) => (store === "core/editor" ? { getCurrentPostId: () => 12 } : {}), dispatch: () => ({}) },
    blocks: { createBlock: () => ({}) },
  },
};
const render = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

afterEach(() => vi.unstubAllGlobals());

describe("ImageCard", () => {
  it("on an edit screen: Save and Set as featured image, no Insert outside an editor", () => {
    vi.stubGlobal("window", {});
    const html = render(<ImageCard image={made} agent={agent} postId={12} onView={() => undefined} />);
    expect(html).toContain(strings.image_save);
    expect(html).toContain(strings.image_featured);
    expect(html).not.toContain(strings.image_insert);
    expect(html).not.toContain(strings.image_drag_hint);
  });

  it("in the block editor: Insert into post too, and the picture can be dragged", () => {
    vi.stubGlobal("window", blockEditorWindow);
    const markup = renderToStaticMarkup(<ImageCard image={made} agent={agent} onView={() => undefined} />);
    const html = markup.replace(/<[^>]+>/g, " ");
    expect(html).toContain(strings.image_insert);
    expect(html).toContain(strings.image_featured);
    expect(html).toContain(strings.image_drag_hint);
    expect(markup).toMatch(/<img[^>]*draggable="true"/);
    expect(markup).toContain('alt="A beach at noon"');
  });

  it("no post and no editor: only Save; without AI Agent: no buttons", () => {
    vi.stubGlobal("window", {});
    const html = render(<ImageCard image={made} agent={agent} postId={0} onView={() => undefined} />);
    expect(html).toContain(strings.image_save);
    expect(html).not.toContain(strings.image_featured);
    expect(render(<ImageCard image={made} postId={12} onView={() => undefined} />)).not.toContain(strings.image_save);
  });

  it("a retouch shows before and after side by side", () => {
    vi.stubGlobal("window", {});
    const retouched: ChatImage = { ...made, kind: "retouched", before: { id: 7, src: "https://site.test/old.jpg", title: "Old" } };
    const markup = renderToStaticMarkup(<ImageCard image={retouched} agent={agent} postId={12} onView={() => undefined} />);
    const html = markup.replace(/<[^>]+>/g, " ");
    expect(html.indexOf(strings.image_before)).toBeGreaterThan(-1);
    expect(html.indexOf(strings.image_after)).toBeGreaterThan(html.indexOf(strings.image_before));
    expect(markup.indexOf("https://site.test/old.jpg")).toBeLessThan(markup.indexOf(made.src));
    expect(html).toContain(strings.image_replace);
  });

  it("Replace shows only for a retouch of a Media Library image on a post", () => {
    vi.stubGlobal("window", {});
    expect(render(<ImageCard image={made} agent={agent} postId={12} onView={() => undefined} />)).not.toContain(strings.image_replace);
    const external: ChatImage = { ...made, kind: "retouched", before: { src: "https://site.test/old.jpg" } };
    expect(render(<ImageCard image={external} agent={agent} postId={12} onView={() => undefined} />)).not.toContain(strings.image_replace);
  });
});

describe("LockedImageCard", () => {
  const apps = [{ slug: "ai-agent", state: "active", open_url: "/wp-admin/admin.php?page=ai-agent" }] as unknown as HubApp[];

  it("a free site sees what the Suite Pass gives, where to get it and where to enter its key", () => {
    const markup = renderToStaticMarkup(<LockedImageCard apps={apps} />);
    expect(markup).toContain(strings.image_locked_title);
    expect(markup).toContain(strings.image_locked_text);
    expect(markup).toContain(strings.image_locked_get);
    expect(markup).toContain("reinventwp.com/suite");
    expect(markup).toContain("page=ai-agent");
  });

  it("a site with a paid licence isn't sent to buy: only to enter the key", () => {
    const markup = renderToStaticMarkup(<LockedImageCard apps={apps} paid lock={{ code: "suite_pass_required", message: "" }} />);
    expect(markup).not.toContain(strings.image_locked_get);
    expect(markup).toContain("page=ai-agent");
  });

  it("the month's images used up: says so, with no Suite Pass links", () => {
    const markup = renderToStaticMarkup(<LockedImageCard apps={apps} lock={{ code: "image_quota_used", message: "This site's 50 images for this month are used up. They start again on January 1, 2027." }} />).replace(/&#x27;/g, "'");
    expect(markup).toContain(strings.image_locked_quota_title);
    expect(markup).toContain("They start again on January 1, 2027.");
    expect(markup).not.toContain(strings.image_locked_get);
    expect(markup).not.toContain("page=ai-agent");
  });
});

describe("a tool switched off on the MCP page", () => {
  const admin = { location: { origin: "https://site.test", pathname: "/wp-admin/post.php" } };
  const href = "https://site.test/wp-admin/admin.php?page=rwpai-settings&amp;path=mcp&amp;tab=tools&amp;tool=wordpress%2Fwp-save-image";

  it("the error links to Active tools in a new tab", () => {
    vi.stubGlobal("window", admin);
    const markup = renderToStaticMarkup(<FailedText text={strings.ask_tool_off} toolOff="wordpress/wp-save-image" />);
    expect(markup).toContain(strings.ask_tool_off);
    expect(markup).toContain(`href="${href}"`);
    expect(markup).toContain('target="_blank"');
    expect(markup).toContain('rel="noopener"');
    expect(markup).toContain(strings.ask_tool_off_link);
  });

  it("a step line that hit it links there too; other failures don't", () => {
    vi.stubGlobal("window", admin);
    const off = renderToStaticMarkup(<StepLines steps={[{ id: "1", name: "wordpress/wp-save-image", text: "Save failed: This tool is switched off.", status: "failed", toolOff: true }]} />);
    expect(off).toContain(`href="${href}"`);
    const other = renderToStaticMarkup(<StepLines steps={[{ id: "2", name: "wordpress/wp-save-image", text: "Save failed: no", status: "failed" }]} />);
    expect(other).not.toContain(strings.ask_tool_off_link);
  });

  it("outside wp-admin: the text only", () => {
    vi.stubGlobal("window", { location: { origin: "https://site.test", pathname: "/hello/" } });
    const markup = renderToStaticMarkup(<FailedText text={strings.ask_tool_off} toolOff="wordpress/wp-save-image" />);
    expect(markup).toContain(strings.ask_tool_off);
    expect(markup).not.toContain("<a");
  });
});
