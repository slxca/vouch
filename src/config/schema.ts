import { z } from "zod";
import {
  GUARD_NAMES,
  MUTANT_OPERATORS,
  SUPPORTED_LANGUAGES,
  type GuardName,
} from "../types/domain.js";

/** Default git ref the PR diff is computed against. */
export const DEFAULT_BASE_REF = "origin/main";

/** Default minimum share of mutants the tests must kill (0–1). */
export const DEFAULT_MIN_KILL_RATE = 0.8;

/** Default wall-clock budget for the whole mutation run, in seconds. */
export const DEFAULT_MAX_RUNTIME_SECONDS = 50;

/**
 * Default number of mutants tested in parallel: one less than the number of
 * CPUs (leaving a core for the OS), but never less than one.
 */
export function defaultConcurrency(cpuCount: number): number {
  return Math.max(1, cpuCount - 1);
}

function hasNoDuplicates(items: readonly string[]): boolean {
  return new Set(items).size === items.length;
}

/** A non-empty list of distinct values taken from `allowed`. */
function distinctListOf<const T extends readonly [string, ...string[]]>(
  allowed: T,
) {
  return z
    .array(z.enum(allowed))
    .min(1, "must list at least one value")
    .refine(hasNoDuplicates, "must not contain duplicate values");
}

function buildGuardsShape(): Record<GuardName, z.ZodDefault<z.ZodBoolean>> {
  const entries = GUARD_NAMES.map((name) => [name, z.boolean().default(true)]);
  // Safe cast: `entries` contains exactly one schema for every guard name.
  return Object.fromEntries(entries) as Record<
    GuardName,
    z.ZodDefault<z.ZodBoolean>
  >;
}

function buildMutationSchema(cpuCount: number) {
  return z.strictObject({
    enabled: z.boolean().default(true),
    min_kill_rate: z.number().min(0).max(1).default(DEFAULT_MIN_KILL_RATE),
    max_runtime_seconds: z
      .number()
      .int()
      .positive()
      .default(DEFAULT_MAX_RUNTIME_SECONDS),
    concurrency: z
      .number()
      .int()
      .positive()
      .default(defaultConcurrency(cpuCount)),
    operators: distinctListOf(MUTANT_OPERATORS).default(() => [
      ...MUTANT_OPERATORS,
    ]),
  });
}

/**
 * Builds the Zod schema for `.vouch.yml`.
 *
 * The CPU count is injected (instead of read from `os`) so the concurrency
 * default stays deterministic in tests. Unknown keys are rejected so typos
 * in the config file fail loudly instead of being silently ignored.
 */
export function createConfigSchema(cpuCount: number) {
  return z.strictObject({
    base_ref: z.string().trim().min(1).default(DEFAULT_BASE_REF),
    languages: distinctListOf(SUPPORTED_LANGUAGES).default(() => [
      ...SUPPORTED_LANGUAGES,
    ]),
    // `prefault` (not `default`) so a missing section is parsed as `{}` and
    // every inner field default still applies.
    guards: z.strictObject(buildGuardsShape()).prefault({}),
    mutation: buildMutationSchema(cpuCount).prefault({}),
  });
}

/** Fully resolved vouch configuration, with every default applied. */
export type VouchConfig = z.output<ReturnType<typeof createConfigSchema>>;
