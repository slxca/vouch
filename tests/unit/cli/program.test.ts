import { describe, expect, it } from "vitest";
import { runCli, type CliDeps } from "../../../src/cli/program.js";

function deps(): CliDeps {
  const fail = () => Promise.reject(new Error("unexpected"));
  return {
    check: {
      cwd: "/repo", loadConfig: fail, runners: [], mutate: fail, writeFile: fail,
      git: { getDiff: fail, readFileAtRef: fail, readWorkingFile: fail },
      stdout: () => undefined, stderr: () => undefined,
    },
    init: { cwd: "/repo", writeIfAbsent: () => Promise.resolve(true), log: () => undefined },
  };
}

describe("runCli", () => {
  it("exits 2 on unknown options", async () => {
    expect(await runCli(["check", "--bogus"], deps())).toBe(2);
  });

  it("exits 2 when check hits a runtime error", async () => {
    expect(await runCli(["check", "--no-mutation"], deps())).toBe(2);
  });

  it("exits 0 for init", async () => {
    expect(await runCli(["init"], deps())).toBe(0);
  });
});
