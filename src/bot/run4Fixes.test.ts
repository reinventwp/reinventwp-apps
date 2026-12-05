import { describe, expect, it } from "vitest";
import strings from "../strings";
import { turnOnGroup } from "./agent";
import { menuNameOf, menuText, pageNameOf, rememberReading, runPageAction, selfAction, selfRefusal, type PageRunDeps } from "./pageActions";
import type { PageContext } from "./pageContext";
import type { AgentTool } from "./types";
import type { AgentMode } from "./useAgentMode";

/**
 * A tiny DOM for Node (the tests have none): elements with attributes, children, closest, querySelector(All) for the
 * simple selectors the code uses ("a[href]", "tr[data-plugin]", 'input[name="x"]', '[name="x"]', "form", "#id", ".class",
 * and descendant chains of those), text nodes, and form fields.
 */
interface Fake {
  nodeType: number;
  tagName: string;
  attrs: Record<string, string>;
  childNodes: Fake[];
  parent: Fake | null;
  text?: string;
  value?: string;
  checked?: boolean;
  type?: string;
  form?: Fake | null;
  getAttribute(name: string): string | null;
  closest(selector: string): Fake | null;
  querySelector(selector: string): Fake | null;
  querySelectorAll(selector: string): Fake[];
  readonly textContent: string;
  readonly classList: { contains(name: string): boolean };
}

function simpleMatch(node: Fake, part: string): boolean {
  if (node.nodeType !== 1) return false;
  const m = /^([a-z0-9]+)?((?:#[\w-]+|\.[\w-]+|\[[\w\-[\]]+(?:="[^"]*")?\])*)$/i.exec(part.trim());
  if (!m) throw new Error(`fake selector: ${part}`);
  if (m[1] && node.tagName.toLowerCase() !== m[1].toLowerCase()) return false;
  for (const bit of m[2].match(/#[\w-]+|\.[\w-]+|\[[\w\-[\]]+(?:="[^"]*")?\]/g) ?? []) {
    if (bit.startsWith("#") && node.attrs.id !== bit.slice(1)) return false;
    if (bit.startsWith(".") && !(node.attrs.class ?? "").split(/\s+/).includes(bit.slice(1))) return false;
    if (bit.startsWith("[")) {
      const [, name, value] = /^\[([\w\-[\]]+?)(?:="([^"]*)")?\]$/.exec(bit) ?? [];
      const have = name === "value" && node.value !== undefined ? node.value : node.attrs[name];
      if (have === undefined || (value !== undefined && have !== value)) return false;
    }
  }
  return true;
}

/** "a b > c": descendant and child chains, right to left. */
function matches(node: Fake, selector: string): boolean {
  return selector.split(",").some((alt) => {
    const parts = alt.trim().split(/\s*(>)\s*|\s+/).filter((part) => part !== undefined && part !== "");
    let i = parts.length - 1;
    if (!simpleMatch(node, parts[i])) return false;
    let current: Fake | null = node;
    i -= 1;
    while (i >= 0) {
      const child = parts[i] === ">";
      if (child) i -= 1;
      const want = parts[i];
      let up: Fake | null = current?.parent ?? null;
      if (child) {
        if (!up || !simpleMatch(up, want)) return false;
        current = up;
      } else {
        while (up && !simpleMatch(up, want)) up = up.parent;
        if (!up) return false;
        current = up;
      }
      i -= 1;
    }
    return true;
  });
}

function descendants(node: Fake): Fake[] {
  return node.childNodes.flatMap((child) => (child.nodeType === 1 ? [child, ...descendants(child)] : []));
}

function el(tag: string, attrs: Record<string, string> = {}, children: Array<Fake | string> = [], extra: Partial<Fake> = {}): Fake {
  const node: Fake = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    attrs,
    childNodes: [],
    parent: null,
    getAttribute: (name) => (name === "value" && node.value !== undefined ? node.value : (attrs[name] ?? null)),
    closest(selector) {
      for (let at: Fake | null = node; at; at = at.parent) if (matches(at, selector)) return at;
      return null;
    },
    querySelector: (selector) => descendants(node).find((item) => matches(item, selector)) ?? null,
    querySelectorAll: (selector) => descendants(node).filter((item) => matches(item, selector)),
    get textContent(): string {
      return node.childNodes.map((child) => (child.nodeType === 3 ? (child.text ?? "") : child.textContent)).join("");
    },
    classList: { contains: (name) => (attrs.class ?? "").split(/\s+/).includes(name) },
    ...extra,
  };
  node.childNodes = children.map((child) => {
    const item = typeof child === "string" ? ({ nodeType: 3, text: child, childNodes: [], parent: null, get textContent() { return child; } } as unknown as Fake) : child;
    item.parent = node;
    return item;
  });
  return node;
}

/** Sets `form` on every field of a form, like the browser does. */
function formOf(form: Fake): Fake {
  for (const item of descendants(form)) if (["INPUT", "BUTTON", "SELECT", "TEXTAREA"].includes(item.tagName)) item.form = form;
  return form;
}

const input = (attrs: Record<string, string>, extra: Partial<Fake> = {}) => el("input", attrs, [], { value: attrs.value ?? "", type: attrs.type ?? "text", ...extra });
const here = new URL("http://site.test/wp-admin/plugins.php");
const SELF = "ai-agent/ai-agent.php";
const asElement = (node: Fake) => node as unknown as Element;

/** The Plugins screen's row for a plugin, as WordPress prints it (class-wp-plugins-list-table.php). */
function pluginRow(file: string, name: string) {
  const deactivate = el("a", { href: `plugins.php?action=deactivate&plugin=${encodeURIComponent(file)}&plugin_status=all&_wpnonce=abc`, "aria-label": `Deactivate ${name}` }, ["Deactivate"]);
  const settings = el("a", { href: "admin.php?page=ai-agent" }, ["Settings"]);
  const autoUpdate = el("a", { href: `plugins.php?action=enable-auto-update&plugin=${encodeURIComponent(file)}`, class: "toggle-auto-update" }, ["Enable auto-updates"]);
  const checkbox = input({ type: "checkbox", name: "checked[]", value: file }, { checked: false });
  const row = el("tr", { class: "active", "data-slug": file.split("/")[0], "data-plugin": file }, [
    el("th", { class: "check-column" }, [checkbox]),
    el("td", { class: "plugin-title" }, [el("strong", {}, [name]), el("div", { class: "row-actions visible" }, [el("span", { class: "deactivate" }, [deactivate]), el("span", { class: "settings" }, [settings])])]),
    el("td", { class: "column-auto-updates" }, [autoUpdate]),
  ]);
  return { row, deactivate, settings, autoUpdate, checkbox };
}

describe("case 37: page actions never deactivate, delete, update or edit AI Agent itself (by plugin, not label)", () => {
  it("refuses the Plugins screen's Deactivate link for AI Agent, with the site tool's words", () => {
    const { deactivate } = pluginRow(SELF, "Reinvent AI Agent");
    expect(selfAction(asElement(deactivate), here, SELF)).toBe("deactivate");
    expect(selfRefusal(asElement(deactivate), { here, self: SELF })).toBe(strings.page_self_deactivate);
    expect(strings.page_self_deactivate).toBe("AI Agent runs this connection, so it can not be deactivated from here. Do it on the Plugins screen.");
  });

  it("goes by the plugin file, not the label: another plugin's Deactivate is fine; a renamed label for AI Agent is still refused", () => {
    const other = pluginRow("reinvent-media-cleanup/media-cleanup.php", "Reinvent Media Cleanup");
    expect(selfAction(asElement(other.deactivate), here, SELF)).toBeNull();
    const renamed = pluginRow(SELF, "Something else entirely");
    expect(selfAction(asElement(renamed.deactivate), here, SELF)).toBe("deactivate");
    // A folder renamed on the site: AI Agent sends its real file.
    const moved = pluginRow("my-agent/ai-agent.php", "Reinvent AI Agent");
    expect(selfAction(asElement(moved.deactivate), here, "my-agent/ai-agent.php")).toBe("deactivate");
    expect(selfRefusal(asElement(moved.deactivate), { here, self: undefined })).toBeNull();
  });

  it("leaves AI Agent's harmless links alone (Settings, auto-updates)", () => {
    const { settings, autoUpdate } = pluginRow(SELF, "Reinvent AI Agent");
    expect(selfAction(asElement(settings), here, SELF)).toBeNull();
    expect(selfAction(asElement(autoUpdate), here, SELF)).toBeNull();
  });

  it("refuses delete, update now and the file editor links that name AI Agent", () => {
    const del = el("a", { href: `plugins.php?action=delete-selected&checked%5B0%5D=x&checked[]=${encodeURIComponent(SELF)}&_wpnonce=a`, class: "delete" }, ["Delete"]);
    expect(selfAction(asElement(del), here, SELF)).toBe("delete");
    const update = el("a", { href: `update.php?action=upgrade-plugin&plugin=${encodeURIComponent(SELF)}&_wpnonce=a`, class: "update-link" }, ["update now"]);
    expect(selfAction(asElement(update), here, SELF)).toBe("update");
    const edit = el("a", { href: `plugin-editor.php?plugin=${encodeURIComponent(SELF)}&file=ai-agent%2Fcomponents%2Fbot-mcp.php` }, ["bot-mcp.php"]);
    expect(selfAction(asElement(edit), here, SELF)).toBe("edit");
    expect(selfRefusal(asElement(edit), { here, self: SELF })).toBe(strings.page_self_edit);
  });

  it("refuses the Apps hub's Deactivate on AI Agent's card (its deactivate_url names the app by its folder)", () => {
    const hub = new URL("http://site.test/wp-admin/admin.php?page=reinventwp-apps");
    // The URL the hub really prints (dev/data.js, from the hub's PHP).
    const card = el("a", { href: "http://site.test/wp-admin/admin-post.php?action=reinventwp_apps_deactivate&app=ai-agent&_wpnonce=a49eea06d9" }, ["Deactivate"]);
    expect(selfAction(asElement(card), hub, SELF)).toBe("deactivate");
    const other = el("a", { href: "http://site.test/wp-admin/admin-post.php?action=reinventwp_apps_deactivate&app=reinvent-watermark&_wpnonce=ce3be8c8f2" }, ["Deactivate"]);
    expect(selfAction(asElement(other), hub, SELF)).toBeNull();
    const open = el("a", { href: "http://site.test/wp-admin/admin.php?page=rwpai-settings" }, ["Open"]);
    expect(selfAction(asElement(open), hub, SELF)).toBeNull();
  });

  it("refuses a bulk Apply that would deactivate or delete AI Agent with it, and allows it without AI Agent ticked", () => {
    const mine = pluginRow(SELF, "Reinvent AI Agent");
    const other = pluginRow("reinvent-media-cleanup/media-cleanup.php", "Reinvent Media Cleanup");
    const select = el("select", { name: "action", id: "bulk-action-selector-top" }, [], { value: "deactivate-selected" });
    const apply = input({ type: "submit", id: "doaction", value: "Apply" });
    const form = formOf(el("form", { id: "bulk-action-form", method: "post" }, [el("div", {}, [select, apply]), el("table", {}, [el("tbody", {}, [mine.row, other.row])])]));
    expect(form.tagName).toBe("FORM");
    other.checkbox.checked = true;
    expect(selfAction(asElement(apply), here, SELF)).toBeNull();
    mine.checkbox.checked = true;
    expect(selfAction(asElement(apply), here, SELF)).toBe("deactivate");
    select.value = "delete-selected";
    expect(selfAction(asElement(apply), here, SELF)).toBe("delete");
    select.value = "-1";
    expect(selfAction(asElement(apply), here, SELF)).toBeNull();
    // Ticking the box alone changes nothing yet (the Apply is what's refused).
    expect(selfAction(asElement(mine.checkbox), here, SELF)).toBeNull();
  });

  it("refuses the delete confirmation's \"Yes, delete these files\" and the file editor's Update File for AI Agent", () => {
    const yes = input({ type: "submit", id: "submit", value: "Yes, delete these files" });
    formOf(el("form", { method: "post", action: "plugins.php?action=delete-selected" }, [input({ type: "hidden", name: "action", value: "delete-selected" }), input({ type: "hidden", name: "checked[]", value: SELF }), yes]));
    expect(selfAction(asElement(yes), here, SELF)).toBe("delete");
    const editor = new URL("http://site.test/wp-admin/plugin-editor.php?plugin=ai-agent%2Fai-agent.php");
    const save = input({ type: "submit", id: "submit", value: "Update File" });
    const code = el("textarea", { name: "newcontent", id: "newcontent" }, [], { value: "<?php" });
    formOf(el("form", { id: "template", method: "post" }, [code, input({ type: "hidden", name: "action", value: "update" }), input({ type: "hidden", name: "file", value: "ai-agent/components/bot-mcp.php" }), input({ type: "hidden", name: "plugin", value: SELF }), save]));
    expect(selfAction(asElement(save), editor, SELF)).toBe("edit");
    expect(selfAction(asElement(code), editor, SELF)).toBe("edit");
    // Another plugin's file in the editor is not AI Agent's business here.
    const otherSave = input({ type: "submit", value: "Update File" });
    formOf(el("form", { id: "template" }, [input({ type: "hidden", name: "plugin", value: "hello.php" }), otherSave]));
    expect(selfAction(asElement(otherSave), editor, SELF)).toBeNull();
  });
});

describe("case 37 end to end: page/click on AI Agent's Deactivate is refused in every mode, before any card", () => {
  const deps = (mode: AgentMode, self?: string): PageRunDeps => ({
    env: { labelOf: (element) => (element as unknown as { label: string }).label, visible: () => true, here, pageName: () => "Plugins › Installed Plugins", self },
    mode: async () => mode,
    unsaved: () => false,
    counts: { question: 0, steps: new Map() },
    firstCard: () => false,
    reread: () => null,
    latest: () => null,
    notices: () => [],
    leaving: () => undefined,
    stayed: () => undefined,
    waitStay: async () => "stayed",
    settle: async () => undefined,
    navigate: () => undefined,
    menuName: () => "",
  });

  it("no card, no click, the site tool's words; another plugin's Deactivate still gets its card", async () => {
    const mine = pluginRow(SELF, "Reinvent AI Agent");
    const other = pluginRow("reinvent-media-cleanup/media-cleanup.php", "Reinvent Media Cleanup");
    let clicks = 0;
    for (const [link, label] of [[mine.deactivate, "Deactivate Reinvent AI Agent"], [other.deactivate, "Deactivate Reinvent Media Cleanup"]] as const) {
      Object.assign(link, { isConnected: true, disabled: false, label, click: () => void (clicks += 1) });
    }
    const context: PageContext = { url: here.href, screen: "plugins", title: "Plugins", text: "", controls: [
      { id: "c1", kind: "link", label: "Deactivate Reinvent AI Agent" },
      { id: "c2", kind: "link", label: "Deactivate Reinvent Media Cleanup" },
    ] } as PageContext;
    rememberReading(context, new Map([["c1", asElement(mine.deactivate)], ["c2", asElement(other.deactivate)]]));
    for (const mode of ["manual", "auto", "bypass"] as AgentMode[]) {
      for (const approved of [false, true]) {
        const outcome = await runPageAction({ id: "x", name: "page/click", input: { id: "c1" } }, approved, { turn: "t", step: 0 }, false, deps(mode, SELF));
        expect(outcome).toEqual({ result: null, error: strings.page_self_deactivate });
      }
    }
    // Without AI Agent's file in the config (never with 1.1.0) the folder on WordPress.org is assumed.
    expect((await runPageAction({ id: "x", name: "page/click", input: { id: "c1" } }, true, { turn: "t", step: 0 }, false, deps("bypass"))).error).toBe(strings.page_self_deactivate);
    expect(clicks).toBe(0);
    const card = await runPageAction({ id: "y", name: "page/click", input: { id: "c2" } }, false, { turn: "t", step: 0 }, false, deps("manual", SELF));
    expect(card.approval).toContain('Click "Deactivate Reinvent Media Cleanup" on Plugins › Installed Plugins');
  });
});

describe("run 4: page names never include the menu's count badge", () => {
  /** WordPress' menu item for Plugins with its update badge (wp-admin/menu.php). */
  const pluginsMenu = () =>
    el("div", { id: "adminmenu" }, [
      el("li", { class: "wp-has-submenu wp-has-current-submenu menu-top" }, [
        el("a", { href: "plugins.php", class: "menu-top" }, [
          el("div", { class: "wp-menu-name" }, ["Plugins ", el("span", { class: "update-plugins count-0" }, [el("span", { class: "plugin-count" }, ["0"])])]),
        ]),
        el("ul", { class: "wp-submenu" }, [el("li", { class: "current" }, [el("a", { href: "plugins.php" }, ["Installed Plugins"])])]),
      ]),
      el("li", { class: "menu-top" }, [
        el("a", { href: "edit-comments.php", class: "menu-top" }, [
          el("div", { class: "wp-menu-name" }, ["Comments ", el("span", { class: "awaiting-mod count-3" }, [el("span", { class: "pending-count" }, ["3"]), el("span", { class: "screen-reader-text" }, ["3 Comments in moderation"])])]),
        ]),
        el("ul", { class: "wp-submenu" }, [el("li", {}, [el("a", { href: "edit-comments.php" }, ["All Comments"])])]),
      ]),
    ]);

  it("Plugins › Installed Plugins, not \"Plugins 0 › Installed Plugins\"", () => {
    const menu = pluginsMenu();
    const doc = { querySelector: (selector: string) => menu.querySelector(selector.replace(/#adminmenu\s+/g, "")), querySelectorAll: (selector: string) => menu.querySelectorAll(selector.replace(/#adminmenu\s+/g, "")) };
    expect(pageNameOf(doc as unknown as Document, "Plugins")).toBe("Plugins › Installed Plugins");
    // The top-level link comes first in the menu, so it names the page; without its "3 Comments in moderation" badge.
    expect(menuNameOf(doc as unknown as Document, new URL("http://site.test/wp-admin/edit-comments.php"))).toBe("Comments");
  });

  it("menuText drops every badge kind and keeps plain names (numbers that are part of a name stay)", () => {
    expect(menuText(asElement(el("div", {}, ["Updates ", el("span", { class: "update-plugins count-35" }, [el("span", { class: "update-count" }, ["35"])])])))).toBe("Updates");
    expect(menuText(asElement(el("div", {}, ["Section 508 checks"])))).toBe("Section 508 checks");
    expect(menuText(null)).toBe("");
  });
});

describe("run 4, cases 45, 48, 50: a Turn it on card for a read switches on reads only", () => {
  const tool = (name: string, label: string, readonly: boolean): AgentTool => ({ name, label, description: "", input_schema: null, readonly, destructive: false, off: true });
  const SIZE = tool("reinvent-database-cleaner/get-size", "Get database size", true);
  const STATUS = tool("reinvent-database-cleaner/get-status", "Check Database Cleaner status", true);
  const OPTIMIZE = tool("reinvent-database-cleaner/optimize-tables", "Optimize database tables", false);
  const W_GET = tool("reinvent-watermark/get-settings", "Get Watermark settings", true);
  const W_SET = tool("reinvent-watermark/set-settings", "Set Watermark settings", false);
  const W_ADD = tool("reinvent-watermark/add-watermark", "Add watermark to images", false);
  const R_STATUS = tool("reinvent-retina-images/get-status", "Check Retina Images status", true);
  const R_SET = tool("reinvent-retina-images/set-settings", "Set Retina Images settings", false);
  const R_STOP = tool("reinvent-retina-images/stop-job", "Stop the running job", false);
  const labels = (list: AgentTool[]) => list.map((item) => item.label);

  it("45: reading the database size never switches on Optimize database tables", () => {
    const sent = [SIZE, STATUS, OPTIMIZE];
    expect(labels(turnOnGroup(SIZE, sent, sent, []))).toEqual(["Get database size", "Check Database Cleaner status"]);
  });

  it("48 and 50: the settings and job writes stay off on a read's card", () => {
    expect(labels(turnOnGroup(W_GET, [W_GET, W_SET, W_ADD], [W_GET, W_SET, W_ADD], []))).toEqual(["Get Watermark settings"]);
    expect(labels(turnOnGroup(R_STATUS, [R_STATUS, R_SET, R_STOP], [R_STATUS, R_SET, R_STOP], [{ id: "c2", name: R_STOP.name, input: {} }]))).toEqual(["Check Retina Images status"]);
  });

  it("a change's card names the change and its plugin's reads, never other changes merely sent", () => {
    expect(labels(turnOnGroup(OPTIMIZE, [SIZE, OPTIMIZE, STATUS], [SIZE, OPTIMIZE, STATUS], []))).toEqual(["Optimize database tables", "Get database size", "Check Database Cleaner status"]);
    expect(labels(turnOnGroup(W_SET, [W_GET, W_SET, W_ADD], [W_GET, W_SET, W_ADD], []))).toEqual(["Set Watermark settings", "Get Watermark settings"]);
    // A change called in the same step as another change joins its card (both get asked once).
    expect(labels(turnOnGroup(W_SET, [W_GET, W_SET, W_ADD], [W_GET, W_SET, W_ADD], [{ id: "c2", name: W_ADD.name, input: {} }]))).toEqual(["Set Watermark settings", "Add watermark to images", "Get Watermark settings"]);
  });
});

describe("run 4: the New chat confirm has its own name", () => {
  it("the dialog's button isn't called \"New chat\" like the + button behind it", async () => {
    const { readFileSync } = await import("node:fs");
    const panel = readFileSync(new URL("./AssistantPanel.tsx", import.meta.url), "utf8");
    const dialog = panel.slice(panel.indexOf("title={strings.ask_new_title}"), panel.indexOf("</ButtonDialog>"));
    expect(dialog).toContain("{strings.ask_new_confirm}");
    expect(dialog).not.toMatch(/>\s*\{strings\.ask_new\}\s*</);
    expect(strings.ask_new_confirm).not.toBe(strings.ask_new);
  });
});
