import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parse as parseYaml, YAMLParseError } from "yaml";
import type { z } from "zod";
import { createConfigSchema, type VouchConfig } from "./schema.js";

/** File name of the vouch config, looked up in the repository root. */
export const CONFIG_FILE_NAME = ".vouch.yml";

/** Reads text files from disk. Injected so the loader can be unit-tested. */
export interface ConfigFileReader {
  /** Returns the file contents, or `null` when the file does not exist. */
  readTextFile(filePath: string): Promise<string | null>;
}

/** Options for {@link loadConfig}. */
export interface LoadConfigOptions {
  /** Directory that contains `.vouch.yml` (usually the repository root). */
  readonly cwd: string;
  /** File reader; defaults to {@link nodeConfigFileReader}. */
  readonly reader?: ConfigFileReader;
  /** CPU count used for the concurrency default; defaults to `os.cpus().length`. */
  readonly cpuCount?: number;
}

/** Options for {@link parseConfig}. */
export interface ParseConfigOptions {
  /** Path shown in error messages. */
  readonly filePath: string;
  /** CPU count used for the concurrency default. */
  readonly cpuCount: number;
}

/** Thrown when `.vouch.yml` is not valid YAML or does not match the schema. */
export class ConfigError extends Error {
  override readonly name = "ConfigError";

  constructor(
    /** Path of the offending config file. */
    readonly filePath: string,
    /** One human-readable line per problem found. */
    readonly problems: readonly string[],
  ) {
    super(`Invalid ${filePath}:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  }
}

function isMissingFileError(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** {@link ConfigFileReader} backed by the real file system. */
export const nodeConfigFileReader: ConfigFileReader = {
  async readTextFile(filePath) {
    try {
      return await readFile(filePath, "utf8");
    } catch (error) {
      if (isMissingFileError(error)) return null;
      throw error;
    }
  },
};

function parseYamlText(yamlText: string, filePath: string): unknown {
  try {
    return parseYaml(yamlText);
  } catch (error) {
    if (!(error instanceof YAMLParseError)) throw error;
    throw new ConfigError(filePath, [`YAML syntax error: ${error.message}`]);
  }
}

function describeIssue(issue: z.core.$ZodIssue): string {
  const location = issue.path.map(String).join(".") || "(root)";
  return `${location}: ${issue.message}`;
}

/**
 * Parses and validates the text of a `.vouch.yml` file, applying defaults.
 * An empty file (or one containing only comments) yields the full defaults.
 *
 * @throws {ConfigError} when the YAML is malformed or fails validation.
 */
export function parseConfig(
  yamlText: string,
  options: ParseConfigOptions,
): VouchConfig {
  // An empty YAML document parses to `null`; treat it like an empty mapping.
  const rawConfig = parseYamlText(yamlText, options.filePath) ?? {};
  const result = createConfigSchema(options.cpuCount).safeParse(rawConfig);
  if (result.success) return result.data;
  throw new ConfigError(options.filePath, result.error.issues.map(describeIssue));
}

/**
 * Loads `.vouch.yml` from `options.cwd`. When the file does not exist, the
 * default configuration is returned.
 *
 * @throws {ConfigError} when the file exists but is invalid.
 */
export async function loadConfig(
  options: LoadConfigOptions,
): Promise<VouchConfig> {
  const filePath = path.join(options.cwd, CONFIG_FILE_NAME);
  const reader = options.reader ?? nodeConfigFileReader;
  const cpuCount = options.cpuCount ?? os.cpus().length;
  const yamlText = (await reader.readTextFile(filePath)) ?? "";
  return parseConfig(yamlText, { filePath, cpuCount });
}
