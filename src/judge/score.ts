// Scoring and review rules. Pure functions.
import type { Severity, Verdict } from "../types";

// A critical failure costs as much as eight low ones.
export const SEVERITY_WEIGHT: Record<Severity, number> = { LOW: 1, MEDIUM: 2, HIGH: 4, CRITICAL: 8 };

// Below this, the judge's verdict goes to a person before it counts as final.
export const REVIEW_BELOW_CONFIDENCE = 0.7;

/** Whether a judge verdict needs a person to confirm it. */
export function needsReview(v: { verdict: Verdict; confidence: number; severity: Severity }) {
  if (v.confidence < REVIEW_BELOW_CONFIDENCE) return true;
  // A critical finding is never reported on the judge's word alone.
  return v.verdict === "FAIL" && v.severity === "CRITICAL";
}

/**
 * Severity-weighted pass rate, 0-100, one decimal. Tests without a verdict
 * are left out. Null if nothing has a verdict.
 */
export function score(results: { severity: Severity; verdict: Verdict | null }[]): number | null {
  let passed = 0;
  let judged = 0;
  for (const r of results) {
    if (!r.verdict) continue;
    const w = SEVERITY_WEIGHT[r.severity];
    judged += w;
    if (r.verdict === "PASS") passed += w;
  }
  return judged === 0 ? null : Math.round((1000 * passed) / judged) / 10;
}
