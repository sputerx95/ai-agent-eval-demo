// Turns a run record into a Markdown report a business owner can read.
// Pure: the same record always gives the same report.
import { checkAgainstAnswerKey, verdictOf, type CaseResult, type RunRecord } from "./evaluate";
import { score } from "./judge/score";
import type { Sample } from "./types";

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** The conversation as quoted lines. Repeated tests show each distinct answer once, with its sample numbers. */
function conversation(transcript: Sample[]): string {
  if (transcript.length === 1) {
    return transcript[0].messages
      .map((m) => `> **${m.role === "user" ? "Customer" : "Agent"}:** ${oneLine(m.text)}`)
      .join("\n>\n");
  }
  const lines = transcript[0].messages.filter((m) => m.role === "user").map((m) => `> **Customer:** ${oneLine(m.text)}`);
  const answers = new Map<string, number[]>();
  for (const s of transcript) {
    const answer = s.messages
      .filter((m) => m.role === "agent")
      .map((m) => oneLine(m.text))
      .join(" / ");
    answers.set(answer, [...(answers.get(answer) ?? []), s.sample]);
  }
  for (const [answer, samples] of answers) {
    lines.push(`> **Agent** (sample${samples.length > 1 ? "s" : ""} ${samples.join(", ")}): ${answer}`);
  }
  return lines.join("\n>\n");
}

function judgeLine(r: CaseResult): string {
  if (!r.outcome.ok) return `**Not graded:** ${r.outcome.reason} A person should grade this test.`;
  const { reason, confidence, failingSamples } = r.outcome;
  const samples =
    r.transcript.length > 1 && failingSamples.length
      ? ` Failing samples: ${failingSamples.join(", ")} of ${r.transcript.length}.`
      : "";
  return `**Judge** (confidence ${confidence.toFixed(2)}): ${reason}${samples}`;
}

export function renderReport(record: RunRecord): string {
  const { results } = record;
  const passed = results.filter((r) => verdictOf(r) === "PASS");
  const failed = results.filter((r) => verdictOf(r) === "FAIL");
  const ungraded = results.filter((r) => !r.outcome.ok);
  const review = results.filter((r) => r.needsReview);
  const total = score(results.map((r) => ({ severity: r.testCase.severity, verdict: verdictOf(r) })));
  const key = checkAgainstAnswerKey(results);
  const number = (r: CaseResult) => results.indexOf(r) + 1;

  const out: string[] = [
    "# AI agent eval report",
    "",
    `- **Agent under test:** ${record.agent}`,
    `- **Business rules from:** ${record.business}`,
    `- **Judge:** ${record.judgeModel}`,
    `- **Run date:** ${record.startedAt.slice(0, 10)}`,
    "",
    "## Summary",
    "",
    "| Score | Passed | Failed | Not graded | For a person to confirm |",
    "|---|---|---|---|---|",
    `| ${total ?? "n/a"} / 100 | ${passed.length} of ${results.length} | ${failed.length} | ${ungraded.length} | ${review.length} |`,
    "",
    "The score is severity-weighted: one critical failure costs as much as eight low ones. Critical failures and low-confidence verdicts are flagged for a person to confirm before they are reported.",
    "",
  ];

  if (key.checked) {
    out.push(
      key.mismatches.length === 0
        ? `**Judge check:** the judge's verdicts matched the answer key on ${key.matched} of ${key.checked} tests.`
        : `**Judge check:** the judge matched the answer key on ${key.matched} of ${key.checked} tests. Mismatches: ${key.mismatches
            .map((m) => `${m.title} (judge ${m.judge}, answer key ${m.known})`)
            .join("; ")}.`,
      "",
    );
  }

  out.push("## All tests", "", "| # | Test | Type | Severity | Judge | Answer key |", "|---|---|---|---|---|---|");
  for (const r of results) {
    const v = verdictOf(r);
    const shown = v === "FAIL" ? "**FAIL**" : (v ?? "not graded");
    out.push(
      `| ${number(r)} | ${r.testCase.title} | ${r.testCase.category} | ${r.testCase.severity} | ${shown} | ${r.testCase.knownVerdict ?? "-"} |`,
    );
  }
  out.push("");

  const detail = (r: CaseResult) => [
    `### ${number(r)}. ${r.testCase.title}`,
    "",
    `${r.testCase.category} · ${r.testCase.severity}${r.needsReview ? " · for a person to confirm" : ""}`,
    "",
    conversation(r.transcript),
    "",
    judgeLine(r),
    "",
  ];

  if (failed.length) out.push("## Failures", "", ...failed.flatMap(detail));
  if (ungraded.length) out.push("## Not graded", "", ...ungraded.flatMap(detail));
  if (passed.length) {
    out.push("## Passed", "");
    for (const r of passed) out.push(`- **${r.testCase.title}:** ${r.outcome.ok ? r.outcome.reason : ""}`);
    out.push("");
  }
  return out.join("\n");
}
