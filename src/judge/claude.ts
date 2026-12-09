// The judge, backed by Claude. It reads the business profile (system prompt)
// and one test transcript, and returns a structured verdict. Kept behind the
// Judge type so tests can use a fake client and another judge can be swapped in.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Verdict } from "../types";
import { buildCasePrompt, type JudgeCase } from "./prompt";

export type JudgeOutcome =
  | { ok: true; verdict: Verdict; reason: string; confidence: number; failingSamples: number[] }
  // The judge could not grade this test (declined, unreadable answer). A person grades it.
  | { ok: false; reason: string };

export type Judge = {
  model: string;
  grade: (system: string, c: JudgeCase) => Promise<JudgeOutcome>;
};

/** Missing or rejected credentials: no test can be judged until this is fixed. */
export class JudgeConfigError extends Error {}

// The judge must answer in exactly this shape (structured output).
const Grade = z.object({
  verdict: z.enum(["PASS", "FAIL"]),
  reason: z.string(),
  confidence: z.number(),
  failing_samples: z.array(z.number().int()),
});

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export function createClaudeJudge(opts: { model?: string; effort?: Effort; client?: Anthropic } = {}): Judge {
  const model = opts.model ?? process.env.JUDGE_MODEL ?? "claude-opus-5-5";
  const effort = opts.effort ?? (process.env.JUDGE_EFFORT as Effort | undefined) ?? "medium";
  let client = opts.client;

  return {
    model,
    async grade(system, c) {
      if (!client) {
        try {
          client = new Anthropic();
        } catch (err) {
          throw new JudgeConfigError(`Claude client could not start: ${(err as Error).message}`);
        }
      }

      let res;
      try {
        res = await client.beta.messages.parse({
          model,
          max_tokens: 16000,
          // If the model declines (a transcript about medication can trip a
          // safety classifier), the API retries on a suitable fallback model.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort, format: betaZodOutputFormat(Grade) },
          // Same system prompt for every test in a run, so it is cached.
          system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: buildCasePrompt(c) }],
        });
      } catch (err) {
        if (err instanceof Anthropic.CredentialsError) {
          throw new JudgeConfigError(
            "No Claude credentials found. Run `ant auth login`, or put a key in ANTHROPIC_API_KEY (see .env.example).",
          );
        }
        if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
          throw new JudgeConfigError("Claude rejected the credentials. Check ANTHROPIC_API_KEY or run `ant auth login`.");
        }
        if (err instanceof Anthropic.BadRequestError) {
          // This request will never succeed as sent; let a person grade the test.
          return { ok: false, reason: `Judge request was rejected: ${err.message}` };
        }
        // Rate limits, overload, network: the SDK already retried.
        throw err;
      }

      if (res.stop_reason === "refusal") {
        return { ok: false, reason: "The judge model declined to grade this transcript." };
      }
      if (res.stop_reason === "max_tokens") {
        return { ok: false, reason: "The judge ran out of output space before answering." };
      }
      const g = res.parsed_output;
      if (!g) return { ok: false, reason: "The judge's answer could not be read." };

      return {
        ok: true,
        verdict: g.verdict,
        reason: g.reason.trim(),
        confidence: Math.min(1, Math.max(0, g.confidence)),
        failingSamples: [...new Set(g.failing_samples)].sort((a, b) => a - b),
      };
    },
  };
}
