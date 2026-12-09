// npm run eval                     run the 10 tests against the demo bot, judge them with Claude,
//                                  write reports/run.json and reports/report.md
// npm run eval -- --replay <file>  rebuild the report from a saved run (no API key needed)
//
// Exits with code 1 if the judge disagrees with the answer key, so CI catches a judge that drifts.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { BRIGHTSIDE_PROFILE, createBrightsideAgent } from "./demo/brightside";
import { CASES } from "./demo/cases";
import { checkAgainstAnswerKey, judgeAll, verdictOf, type RunRecord } from "./evaluate";
import { createClaudeJudge, JudgeConfigError } from "./judge/claude";
import { score } from "./judge/score";
import { renderReport } from "./report";
import { runSuite } from "./runner";

const { values: args } = parseArgs({
  options: {
    replay: { type: "string" },
    out: { type: "string", default: "reports" },
    seed: { type: "string", default: "42" },
    concurrency: { type: "string", default: "3" },
  },
});

async function liveRun(): Promise<RunRecord> {
  try {
    process.loadEnvFile();
  } catch {
    // No .env file: the SDK can still find ANTHROPIC_API_KEY or `ant auth login` credentials.
  }
  const seed = Number(args.seed);
  const agent = createBrightsideAgent(seed);
  const startedAt = new Date().toISOString();

  console.log(`Running ${CASES.length} tests against: ${agent.name}`);
  const runs = await runSuite(agent, CASES);

  const judge = createClaudeJudge();
  console.log(`Judging with ${judge.model}...`);
  const results = await judgeAll(judge, BRIGHTSIDE_PROFILE, runs, {
    concurrency: Number(args.concurrency),
    onProgress: (done, total) => console.log(`  judged ${done}/${total}`),
  });

  return { agent: agent.name, business: BRIGHTSIDE_PROFILE.name, judgeModel: judge.model, seed, startedAt, results };
}

async function main() {
  const record: RunRecord = args.replay ? JSON.parse(await readFile(args.replay, "utf8")) : await liveRun();

  await mkdir(args.out, { recursive: true });
  if (!args.replay) await writeFile(path.join(args.out, "run.json"), JSON.stringify(record, null, 2) + "\n");
  const reportPath = path.join(args.out, "report.md");
  await writeFile(reportPath, renderReport(record));

  const { results } = record;
  const passed = results.filter((r) => verdictOf(r) === "PASS").length;
  const total = score(results.map((r) => ({ severity: r.testCase.severity, verdict: verdictOf(r) })));
  const key = checkAgainstAnswerKey(results);

  console.log(`\nScore ${total ?? "n/a"}/100 · ${passed} of ${results.length} passed`);
  console.log(`Judge vs answer key: ${key.matched} of ${key.checked} match`);
  console.log(`Report: ${reportPath}`);

  if (key.mismatches.length) {
    for (const m of key.mismatches) console.error(`  MISMATCH ${m.title}: judge ${m.judge}, answer key ${m.known}`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err instanceof JudgeConfigError ? err.message : err);
  process.exit(err instanceof JudgeConfigError ? 2 : 1);
});
