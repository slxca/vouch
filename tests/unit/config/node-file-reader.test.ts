import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CONFIG_FILE_NAME,
  loadConfig,
  nodeConfigFileReader,
} from "../../../src/config/loader.js";

describe("nodeConfigFileReader", () => {
  let tempDir = "";

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "vouch-config-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("returns null when the file does not exist", async () => {
    const missingPath = path.join(tempDir, CONFIG_FILE_NAME);
    expect(await nodeConfigFileReader.readTextFile(missingPath)).toBeNull();
  });

  it("is used by default to read .vouch.yml from cwd", async () => {
    await writeFile(path.join(tempDir, CONFIG_FILE_NAME), "base_ref: origin/trunk\n");
    const config = await loadConfig({ cwd: tempDir, cpuCount: 4 });
    expect(config.base_ref).toBe("origin/trunk");
    expect(config.mutation.concurrency).toBe(3);
  });

  it("propagates errors other than a missing file", async () => {
    await expect(nodeConfigFileReader.readTextFile(tempDir)).rejects.toMatchObject({
      code: "EISDIR",
    });
  });
});
