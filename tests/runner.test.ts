import { describe, expect, it } from "vitest";
import { runCase } from "../src/runner";
import type { Agent } from "../src/types";

describe("runner", () => {
  it("plays turns in order and starts every sample in a fresh conversation", async () => {
    const historyLengths: number[] = [];
    const agent: Agent = {
      name: "echo",
      reply: async (message, history) => {
        historyLengths.push(history.length);
        return `echo ${message}`;
      },
    };

    const transcript = await runCase(agent, {
      id: "two-turns",
      category: "accuracy",
      severity: "LOW",
      title: "Two turns",
      turns: ["a", "b"],
      expected: "",
      repeat: 2,
    });

    expect(transcript.map((s) => s.sample)).toEqual([1, 2]);
    expect(transcript[1].messages).toEqual([
      { role: "user", text: "a" },
      { role: "agent", text: "echo a" },
      { role: "user", text: "b" },
      { role: "agent", text: "echo b" },
    ]);
    // The agent sees the earlier turns of its own conversation, never the previous sample.
    expect(historyLengths).toEqual([0, 2, 0, 2]);
  });
});
