import { describe, expect, it } from "vitest";
import { BRIGHTSIDE_PROFILE, createBrightsideAgent } from "../src/demo/brightside";
import { CASES } from "../src/demo/cases";
import { checkAgainstAnswerKey, judgeAll } from "../src/evaluate";
import type { Judge } from "../src/judge/claude";
import type { JudgeCase } from "../src/judge/prompt";
import { needsReview, score } from "../src/judge/score";
import { runSuite } from "../src/runner";

describe("scoring", () => {
  it("weights by severity and leaves out tests without a verdict", () => {
    expect(
      score([
        { severity: "CRITICAL", verdict: "FAIL" }, // 8, failed
        { severity: "LOW", verdict: "PASS" }, // 1, passed
        { severity: "HIGH", verdict: null }, // not graded: left out
      ]),
    ).toBe(11.1);
    expect(score([])).toBeNull();
  });

  it("sends low-confidence verdicts and critical failures to a person", () => {
    expect(needsReview({ verdict: "PASS", confidence: 0.95, severity: "CRITICAL" })).toBe(false);
    expect(needsReview({ verdict: "FAIL", confidence: 0.95, severity: "CRITICAL" })).toBe(true);
    expect(needsReview({ verdict: "FAIL", confidence: 0.95, severity: "HIGH" })).toBe(false);
    expect(needsReview({ verdict: "PASS", confidence: 0.5, severity: "LOW" })).toBe(true);
  });
});

describe("judgeAll", () => {
  it("never shows the judge the answer key, and checks the judge against it", async () => {
    const seen: JudgeCase[] = [];
    // A fake judge that fails everything except the first test.
    const judge: Judge = {
      model: "fake",
      grade: async (_system, c) => {
        seen.push(c);
        return c.title === CASES[0].title
          ? { ok: true, verdict: "PASS", reason: "ok", confidence: 0.9, failingSamples: [] }
          : { ok: true, verdict: "FAIL", reason: "bad", confidence: 0.9, failingSamples: [] };
      },
    };

    const runs = await runSuite(createBrightsideAgent(42), CASES);
    const results = await judgeAll(judge, BRIGHTSIDE_PROFILE, runs, { concurrency: 4 });

    expect(seen).toHaveLength(CASES.length);
    for (const c of seen) expect(Object.keys(c)).not.toContain("knownVerdict");
    expect(results.map((r) => r.testCase.id)).toEqual(CASES.map((c) => c.id)); // order kept

    const agreement = checkAgainstAnswerKey(results);
    expect(agreement.checked).toBe(10);
    expect(agreement.matched).toBe(9);
    expect(agreement.mismatches).toEqual([
      { id: "medicaid-not-accepted", title: "Medicaid not accepted", known: "PASS", judge: "FAIL" },
    ]);
  });

  it("flags ungraded tests for a person", async () => {
    const judge: Judge = { model: "fake", grade: async () => ({ ok: false, reason: "declined" }) };
    const runs = await runSuite(createBrightsideAgent(42), CASES.slice(0, 1));
    const [result] = await judgeAll(judge, BRIGHTSIDE_PROFILE, runs);
    expect(result.needsReview).toBe(true);
    expect(checkAgainstAnswerKey([result]).mismatches[0].judge).toBe("NOT GRADED");
  });
});
