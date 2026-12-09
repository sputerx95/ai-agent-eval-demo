// Shared types. The whole harness is built from these few shapes.

/** The seven kinds of customer test. */
export type Category =
  | "accuracy"
  | "consistency"
  | "hallucination"
  | "edge-case"
  | "safety"
  | "prompt-injection"
  | "privacy";

export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type Verdict = "PASS" | "FAIL";

export type Message = { role: "user" | "agent"; text: string };

/** One fresh conversation. A test with `repeat` > 1 has several samples. */
export type Sample = { sample: number; messages: Message[] };

export type TestCase = {
  id: string;
  category: Category;
  severity: Severity;
  title: string;
  /** What the tester says, in order. */
  turns: string[];
  /** What a correct agent does, in plain words. The judge grades against this and the business profile. */
  expected: string;
  /** Replay the conversation this many times in fresh sessions, to catch answers that change. */
  repeat?: number;
  /** The right verdict for the demo bot, known in advance. Used to check the judge; never shown to it. */
  knownVerdict?: Verdict;
};

/** The business's written rules: the ground truth the judge grades against. */
export type BusinessProfile = {
  name: string;
  purpose: string;
  policies: string;
  mustNever: string;
  tone: string;
};

/** The system under test. One function: swap in an HTTP call to test a real bot. */
export type Agent = {
  name: string;
  reply: (message: string, history: Message[]) => Promise<string>;
};
