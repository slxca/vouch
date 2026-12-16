import { describe, expect, it } from "vitest";
import { applyMutant, isKilled } from "../../../src/mutation/mutant-task.js";
import { runWorkerPool } from "../../../src/mutation/worker-pool.js";
import { fakeMutant } from "./helpers.js";

describe("applyMutant", () => {
  it("replaces exactly the mutant's offsets", () => {
    expect(applyMutant("a + b + c", fakeMutant("x.ts", "+", "-", 6))).toBe("a + b - c");
  });

  it("handles replacements of a different length", () => {
    expect(applyMutant("a < b", fakeMutant("x.ts", "<", "<=", 2))).toBe("a <= b");
  });

  it("returns null when the source no longer matches the original text", () => {
    expect(applyMutant("a * b", fakeMutant("x.ts", "+", "-", 2))).toBeNull();
  });
});

describe("isKilled", () => {
  it.each([
    ["killed", true],
    ["timeout", true],
    ["survived", false],
    ["error", false],
  ] as const)("%s → %s", (status, expected) => {
    expect(isKilled(status)).toBe(expected);
  });
});

describe("runWorkerPool", () => {
  it("returns results in item order even when tasks finish out of order", async () => {
    const delays = [15, 1, 8, 3];
    const results = await runWorkerPool(["w1", "w2"], delays, async (_worker, delay) => {
      await new Promise((resolve) => setTimeout(resolve, delay));
      return delay * 10;
    });
    expect(results).toEqual([150, 10, 80, 30]);
  });

  it("gives every item to exactly one worker", async () => {
    const seen: string[] = [];
    await runWorkerPool(["w1", "w2", "w3"], ["a", "b", "c", "d", "e"], async (worker, item) => {
      seen.push(item);
      return Promise.resolve(worker);
    });
    expect(seen.sort()).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("returns an empty list for no items", async () => {
    expect(await runWorkerPool(["w1"], [], () => Promise.resolve(1))).toEqual([]);
  });
});
