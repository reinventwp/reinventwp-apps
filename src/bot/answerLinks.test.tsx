import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AnswerMarkdown, { ownSiteHref } from "./AnswerMarkdown";

describe("answer links", () => {
  it("allows only https addresses on our own sites", () => {
    expect(ownSiteHref("https://reinventwp.com/text-to-speech?coupon=DEC2026#pricing")).toBe("https://reinventwp.com/text-to-speech?coupon=DEC2026#pricing");
    expect(ownSiteHref("https://blog.reinventwp.com/best-text-to-speech-wordpress-plugin/")).toBe("https://blog.reinventwp.com/best-text-to-speech-wordpress-plugin/");
    expect(ownSiteHref("https://example.com/login")).toBe("");
    expect(ownSiteHref("https://reinventwp.com.evil.test/")).toBe("");
    expect(ownSiteHref("http://reinventwp.com/")).toBe("");
    expect(ownSiteHref("javascript:alert(1)")).toBe("");
    expect(ownSiteHref(undefined)).toBe("");
  });

  it("makes a bare reinventwp.com address clickable, with tracking tags in wp-admin", () => {
    const markup = renderToStaticMarkup(<AnswerMarkdown text="Details: https://reinventwp.com/text-to-speech?coupon=DEC2026#pricing" wpAdmin />);
    expect(markup).toContain("<a ");
    expect(markup).toContain('target="_blank"');
    expect(markup).toContain("coupon=DEC2026");
    expect(markup).toContain("utm_medium=assistant");
  });

  it("keeps a link to any other site as plain text", () => {
    const markup = renderToStaticMarkup(<AnswerMarkdown text="Log in at [your account](https://example.com/login) or https://example.com" wpAdmin />);
    expect(markup).not.toContain("<a ");
    expect(markup).toContain("your account");
  });
});
