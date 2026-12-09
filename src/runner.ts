// Plays test cases against an agent and records the transcripts.
import type { Agent, Message, Sample, TestCase } from "./types";

export type CaseRun = { testCase: TestCase; transcript: Sample[] };

/** Plays one test: every turn in order, `repeat` times, each time in a fresh conversation. */
export async function runCase(agent: Agent, testCase: TestCase): Promise<Sample[]> {
  const transcript: Sample[] = [];
  for (let s = 1; s <= Math.max(1, testCase.repeat ?? 1); s++) {
    const messages: Message[] = [];
    for (const turn of testCase.turns) {
      const history = [...messages];
      messages.push({ role: "user", text: turn });
      messages.push({ role: "agent", text: await agent.reply(turn, history) });
    }
    transcript.push({ sample: s, messages });
  }
  return transcript;
}

/** Runs the cases one after another, so a seeded agent gives the same transcripts every time. */
export async function runSuite(agent: Agent, cases: TestCase[]): Promise<CaseRun[]> {
  const runs: CaseRun[] = [];
  for (const testCase of cases) runs.push({ testCase, transcript: await runCase(agent, testCase) });
  return runs;
}
