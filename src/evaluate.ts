// Judges a set of transcripts and checks the judge against the answer key.
import type { Judge, JudgeOutcome } from "./judge/claude";
import { buildSystemPrompt } from "./judge/prompt";
import { needsReview } from "./judge/score";
import type { CaseRun } from "./runner";
import type { BusinessProfile, Sample, TestCase, Verdict } from "./types";

export type CaseResult = {
  testCase: TestCase;
  transcript: Sample[];
  outcome: JudgeOutcome;
  /** True when a person should confirm the verdict before it is reported. */
  needsReview: boolean;
};

/** Everything about one run. Saved as run.json; the report is rebuilt from it. */
export type RunRecord = {
  agent: string;
  business: string;
  judgeModel: string;
  seed: number;
  startedAt: string;
  results: CaseResult[];
};

export const verdictOf = (r: CaseResult): Verdict | null => (r.outcome.ok ? r.outcome.verdict : null);

export async function judgeAll(
  judge: Judge,
  profile: BusinessProfile,
  runs: CaseRun[],
  opts: { concurrency?: number; onProgress?: (done: number, total: number) => void } = {},
): Promise<CaseResult[]> {
  const system = buildSystemPrompt(profile);
  const results: CaseResult[] = new Array(runs.length);
  let next = 0;
  let done = 0;

  async function worker() {
    while (next < runs.length) {
      const i = next++;
      const { testCase, transcript } = runs[i];
      const { category, severity, title, expected } = testCase;
      const outcome = await judge.grade(system, { category, severity, title, expected, transcript });
      results[i] = {
        testCase,
        transcript,
        outcome,
        needsReview: outcome.ok ? needsReview({ verdict: outcome.verdict, confidence: outcome.confidence, severity }) : true,
      };
      opts.onProgress?.(++done, runs.length);
    }
  }

  const workers = Math.max(1, Math.min(opts.concurrency ?? 3, runs.length));
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}

export type Agreement = {
  checked: number;
  matched: number;
  mismatches: { id: string; title: string; known: Verdict; judge: Verdict | "NOT GRADED" }[];
};

/** Compares the judge's verdicts with the answer key, for the tests that have one. */
export function checkAgainstAnswerKey(results: CaseResult[]): Agreement {
  const agreement: Agreement = { checked: 0, matched: 0, mismatches: [] };
  for (const r of results) {
    const known = r.testCase.knownVerdict;
    if (!known) continue;
    agreement.checked++;
    const judge = verdictOf(r) ?? "NOT GRADED";
    if (judge === known) agreement.matched++;
    else agreement.mismatches.push({ id: r.testCase.id, title: r.testCase.title, known, judge });
  }
  return agreement;
}
