import { describe, expect, it } from "vitest";
import { isDevSite, readTiming, timingLine } from "./timings";

const round = (total: number, ttft: number, input: number, cached: number, output: number, docs = 0) => ({
  total_ms: total,
  docs_ms: docs,
  docs_searches: 0,
  model_ms: total - 200,
  input_tokens: input,
  cache_read_tokens: cached,
  cache_write_tokens: 0,
  output_tokens: output,
  model_calls: [{ provider: "anthropic", model: "claude-opus-5-5", effort: "medium", ms: total - 200, ttft_ms: ttft, input_tokens: input, cache_read_tokens: cached, output_tokens: output }],
});

describe("readTiming", () => {
  it("reads Services' done.timing", () => {
    const timing = readTiming(round(4434, 2268, 15393, 15305, 81));
    expect(timing?.total_ms).toBe(4434);
    expect(timing?.model_calls).toEqual([{ model: "claude-opus-5-5", ms: 4234, ttft_ms: 2268, input_tokens: 15393, cache_read_tokens: 15305, output_tokens: 81 }]);
  });

  it("is null without a timing (JSON replies, older Services)", () => {
    expect(readTiming(undefined)).toBeNull();
    expect(readTiming({})).toBeNull();
    expect(readTiming("4 s")).toBeNull();
  });

  it("keeps bad numbers out", () => {
    const timing = readTiming({ total_ms: 1000, input_tokens: "lots", model_calls: [null, { ms: -5 }] });
    expect(timing?.input_tokens).toBe(0);
    expect(timing?.model_calls).toEqual([{ model: "", ms: 0, input_tokens: 0, cache_read_tokens: 0, output_tokens: 0 }]);
  });
});

describe("timingLine", () => {
  it("shows the wait, every round, first words, tokens and the rest", () => {
    const rounds = [readTiming(round(4434, 2268, 15393, 15305, 81)), readTiming(round(3225, 2669, 15500, 15397, 153))].filter((item) => item !== null);
    expect(timingLine({ seconds: 8.1, rounds })).toBe("8.1 s · 2 rounds: 4.4 s, 3.2 s · first token 2.3 s, 2.7 s · 30.9k in (30.7k cached) · 234 out · site and network 0.4 s");
  });

  it("names the docs search when there was one", () => {
    const rounds = [readTiming(round(6000, 3000, 9000, 0, 300, 1200))].filter((item) => item !== null);
    expect(timingLine({ seconds: 6.04, rounds })).toBe("6.0 s · 1 round: 6.0 s · first token 3.0 s · docs 1.2 s · 9.0k in (0 cached) · 300 out");
  });

  it("shows the first words on screen and keeps the Approve wait apart", () => {
    const rounds = [readTiming(round(4000, 2000, 15000, 14000, 120)), readTiming(round(3000, 1500, 15200, 15000, 90))].filter((item) => item !== null);
    expect(timingLine({ seconds: 7.5, rounds, firstWords: 2.6, approveWait: 6 })).toBe("7.5 s · first words 2.6 s · 2 rounds: 4.0 s, 3.0 s · first token 2.0 s, 1.5 s · 30.2k in (29.0k cached) · 210 out · site and network 0.5 s · Approve wait 6.0 s");
  });

  it("says when the reply had no server timings", () => {
    expect(timingLine({ seconds: 5.2, rounds: [] })).toBe("5.2 s · no server timings (not streamed)");
  });
  it("shows when the answer's text started, per call that sent any (first_text_ms, Services b96f550)", () => {
    const tool = round(4400, 2300, 15000, 14900, 120);
    const answer = round(5200, 1500, 15200, 15000, 90);
    answer.model_calls[0] = { ...answer.model_calls[0], first_text_ms: 4800 } as typeof answer.model_calls[0];
    const rounds = [readTiming(tool), readTiming(answer)].filter((item) => item !== null);
    expect(rounds[1]?.model_calls[0].first_text_ms).toBe(4800);
    expect(timingLine({ seconds: 10, rounds })).toBe("10.0 s · 2 rounds: 4.4 s, 5.2 s · first token 2.3 s, 1.5 s · first text 4.8 s · 30.2k in (29.9k cached) · 210 out · site and network 0.4 s");
    // A null first_text_ms (a tool round) is left out.
    expect(readTiming({ ...tool, model_calls: [{ ...tool.model_calls[0], first_text_ms: null }] })?.model_calls[0]).not.toHaveProperty("first_text_ms");
  });
});

describe("isDevSite", () => {
  it("is true only on development hosts", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]", "shop.localhost", "mysite.local", "demo.test"]) expect(isDevSite(host)).toBe(true);
    for (const host of ["example.com", "blog.reinventwp.com", "localhost.example.com", "testing.org", ""]) expect(isDevSite(host)).toBe(false);
  });
});
