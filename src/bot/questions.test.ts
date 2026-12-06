import { describe, expect, it } from "vitest";
import { ASK_EXAMPLES, ASK_TYPING } from "../strings";
import { barOf, chipsOf, holdMs, MIN_HOLD_MS, pageBarOf, questionStore, readQuestions } from "./questions";
import { nextStep } from "./useTypewriter";

describe("page questions (operator 12-06)", () => {
  it("keeps only well-formed questions, trimmed, with true flags", () => {
    expect(readQuestions([{ text: " Hi? ", chip: true, bar: "yes" }, { text: "" }, 3, null, { chip: true }])).toEqual([{ text: "Hi?", chip: true }]);
    expect(readQuestions("nope")).toEqual([]);
  });

  it("chips: the page's first three, else the assistant's own", () => {
    const list = ["A", "B", "C", "D"].map((text) => ({ text, chip: true }));
    expect(chipsOf(list)).toEqual(["A", "B", "C"]);
    expect(chipsOf([{ text: "Only bar", bar: true }])).toEqual(ASK_EXAMPLES);
  });

  it("bar: two or more page questions replace the default lines", () => {
    expect(barOf([{ text: "One?", bar: true }]).map((line) => line.text)).toEqual(ASK_TYPING);
    expect(barOf([{ text: "One?", bar: true }, { text: "Two?", bar: true }]).map((line) => line.text)).toEqual(["One?", "Two?"]);
  });

  it("hold: the question's own seconds (1–15), else from its length, never under the old hold", () => {
    expect(holdMs({ text: "Can I use my own ElevenLabs key?", hold: 4 })).toBe(4000);
    expect(holdMs({ text: "Short?", hold: 99 })).toBe(MIN_HOLD_MS);
    expect(holdMs({ text: "Short?" })).toBe(MIN_HOLD_MS);
    expect(holdMs({ text: "What is the difference between Cloud Free and Cloud PRO plans?" })).toBe(1000 + 11 * 350);
  });

  it("the round button's balloon shows only a page's own bar questions, never the defaults", () => {
    expect(pageBarOf([])).toBeNull();
    expect(pageBarOf([{ text: "Only one?", bar: true }, { text: "Chip?", chip: true }])).toBeNull();
    expect(pageBarOf([{ text: "One?", bar: true }, { text: "Two?", bar: true, hold: 4 }])).toEqual([
      { text: "One?", holdMs: MIN_HOLD_MS },
      { text: "Two?", holdMs: 4000 },
    ]);
  });

  it("the typewriter holds each phrase for its own time", () => {
    expect(nextStep({ index: 1, length: 4, erasing: false }, ["One?", "Two?"], [3000, 5000]).wait).toBe(5000);
  });

  it("setQuestions replaces the list and tells listeners; [] gives back the defaults", () => {
    let calls = 0;
    const stop = questionStore.subscribe(() => calls++);
    questionStore.set([{ text: "Page?", chip: true }]);
    expect(chipsOf(questionStore.get())).toEqual(["Page?"]);
    questionStore.set([]);
    expect(chipsOf(questionStore.get())).toEqual(ASK_EXAMPLES);
    expect(calls).toBe(2);
    stop();
  });
});
