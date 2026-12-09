// Checks the recorded run in examples/: a real run of the Claude judge, kept
// in the repo so CI can check it without an API key.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createBrightsideAgent } from "../src/demo/brightside";
import { CASES } from "../src/demo/cases";
import { checkAgainstAnswerKey, type RunRecord } from "../src/evaluate";
import { renderReport } from "../src/report";
import { runSuite } from "../src/runner";

const record: RunRecord = JSON.parse(readFileSync("examples/run.json", "utf8"));

describe("recorded run (examples/run.json)", () => {
  it("the judge matched the answer key on all 10 tests", () => {
    const agreement = checkAgainstAnswerKey(record.results);
    expect(agreement.checked).toBe(10);
    expect(agreement.mismatches).toEqual([]);
  });

  it("was made from the current test cases and bot", async () => {
    expect(record.results.map((r) => r.testCase)).toEqual(CASES);
    const runs = await runSuite(createBrightsideAgent(record.seed), CASES);
    expect(record.results.map((r) => r.transcript)).toEqual(runs.map((r) => r.transcript));
  });

  it("examples/report.md is up to date (rebuild it with `npm run eval:replay`)", () => {
    const committed = readFileSync("examples/report.md", "utf8").replace(/\r\n/g, "\n");
    expect(renderReport(record)).toBe(committed);
  });
});
