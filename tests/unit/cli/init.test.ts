import { describe, expect, it } from "vitest";
import { CONFIG_TEMPLATE, runInit } from "../../../src/cli/commands/init.js";
import { parseConfig } from "../../../src/config/loader.js";

describe("vouch init", () => {
  it("ships a template that is valid config", () => {
    const config = parseConfig(CONFIG_TEMPLATE, { filePath: ".vouch.yml", cpuCount: 4 });
    expect(config).toEqual(parseConfig("", { filePath: ".vouch.yml", cpuCount: 4 }));
  });

  it("writes the template, or leaves an existing file alone", async () => {
    const logs: string[] = [];
    const deps = (created: boolean) => ({
      cwd: "/repo",
      writeIfAbsent: () => Promise.resolve(created),
      log: (message: string) => void logs.push(message),
    });
    expect(await runInit(deps(true))).toBe(0);
    expect(await runInit(deps(false))).toBe(0);
    expect(logs).toEqual(["Created .vouch.yml", ".vouch.yml already exists; left unchanged"]);
  });
});
