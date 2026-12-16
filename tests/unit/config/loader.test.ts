import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CONFIG_FILE_NAME,
  ConfigError,
  loadConfig,
  parseConfig,
  type ConfigFileReader,
} from "../../../src/config/loader.js";

const CWD = "/repo";
const CONFIG_PATH = path.join(CWD, CONFIG_FILE_NAME);

/** In-memory reader that records which paths were requested. */
function fakeReader(content: string | null) {
  const requestedPaths: string[] = [];
  const reader: ConfigFileReader = {
    readTextFile(filePath) {
      requestedPaths.push(filePath);
      return Promise.resolve(content);
    },
  };
  return { reader, requestedPaths };
}

function parse(yamlText: string, cpuCount = 8) {
  return parseConfig(yamlText, { filePath: CONFIG_PATH, cpuCount });
}

function expectConfigError(yamlText: string): ConfigError {
  try {
    parse(yamlText);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return error as ConfigError;
  }
  throw new Error("expected parseConfig to throw a ConfigError");
}

const EXPECTED_DEFAULTS = {
  base_ref: "origin/main",
  languages: ["typescript", "python"],
  guards: {
    test_tampering: true,
    error_masking: true,
    oracle_less_tests: true,
    tautological_assertions: true,
    mock_only_tests: true,
  },
  mutation: {
    enabled: true,
    min_kill_rate: 0.8,
    max_runtime_seconds: 50,
    concurrency: 7,
    operators: [
      "comparison_boundary",
      "equality_flip",
      "logical_negation",
      "arithmetic_shift",
      "boolean_literal",
    ],
  },
};

describe("loadConfig defaults", () => {
  it("returns the full defaults when .vouch.yml does not exist", async () => {
    const { reader, requestedPaths } = fakeReader(null);
    const config = await loadConfig({ cwd: CWD, reader, cpuCount: 8 });
    expect(config).toEqual(EXPECTED_DEFAULTS);
    expect(requestedPaths).toEqual([CONFIG_PATH]);
  });

  it.each(["", "\n\n", "# only a comment\n"])(
    "returns the full defaults for an empty document (%j)",
    (yamlText) => {
      expect(parse(yamlText)).toEqual(EXPECTED_DEFAULTS);
    },
  );

  it.each([
    { cpuCount: 16, expected: 15 },
    { cpuCount: 2, expected: 1 },
    { cpuCount: 1, expected: 1 },
    { cpuCount: 0, expected: 1 },
  ])("uses $expected workers when $cpuCount CPUs are available", ({ cpuCount, expected }) => {
    expect(parse("", cpuCount).mutation.concurrency).toBe(expected);
  });

  it("falls back to the machine CPU count when none is injected", async () => {
    const { reader } = fakeReader(null);
    const config = await loadConfig({ cwd: CWD, reader });
    expect(config.mutation.concurrency).toBe(Math.max(1, os.cpus().length - 1));
  });

  it("returns fresh default arrays on every call", () => {
    const first = parse("");
    first.languages.pop();
    first.mutation.operators.pop();
    expect(parse("")).toEqual(EXPECTED_DEFAULTS);
  });
});

const FULL_OVERRIDE_YAML = [
  "base_ref: origin/develop",
  "languages: [python]",
  "guards:",
  "  test_tampering: false",
  "  error_masking: false",
  "  oracle_less_tests: false",
  "  tautological_assertions: false",
  "  mock_only_tests: false",
  "mutation:",
  "  enabled: false",
  "  min_kill_rate: 0.5",
  "  max_runtime_seconds: 120",
  "  concurrency: 3",
  "  operators: [logical_negation, equality_flip]",
].join("\n");

const EXPECTED_FULL_OVERRIDE = {
  base_ref: "origin/develop",
  languages: ["python"],
  guards: {
    test_tampering: false,
    error_masking: false,
    oracle_less_tests: false,
    tautological_assertions: false,
    mock_only_tests: false,
  },
  mutation: {
    enabled: false,
    min_kill_rate: 0.5,
    max_runtime_seconds: 120,
    concurrency: 3,
    operators: ["logical_negation", "equality_flip"],
  },
};

describe("loadConfig overrides", () => {
  it("applies every field from a fully specified file", async () => {
    const { reader } = fakeReader(FULL_OVERRIDE_YAML);
    const config = await loadConfig({ cwd: CWD, reader, cpuCount: 8 });
    expect(config).toEqual(EXPECTED_FULL_OVERRIDE);
  });

  it("keeps defaults for fields a partial section leaves out", () => {
    const config = parse("guards:\n  oracle_less_tests: false\nmutation:\n  min_kill_rate: 1\n");
    expect(config.guards).toEqual({ ...EXPECTED_DEFAULTS.guards, oracle_less_tests: false });
    expect(config.mutation).toEqual({ ...EXPECTED_DEFAULTS.mutation, min_kill_rate: 1 });
  });

  it.each([0, 1])("accepts the boundary kill rate %d", (rate) => {
    expect(parse(`mutation:\n  min_kill_rate: ${rate}\n`).mutation.min_kill_rate).toBe(rate);
  });

  it("trims whitespace around base_ref", () => {
    expect(parse('base_ref: "  upstream/main  "').base_ref).toBe("upstream/main");
  });
});

describe("loadConfig invalid YAML", () => {
  it.each([
    { name: "an unclosed flow sequence", yamlText: "languages: [python\n" },
    { name: "a tab-indented block", yamlText: "mutation:\n\tenabled: true\n" },
    { name: "a duplicate key", yamlText: "base_ref: a\nbase_ref: b\n" },
    { name: "an unterminated string", yamlText: 'base_ref: "origin/main\n' },
  ])("throws a ConfigError for $name", ({ yamlText }) => {
    const error = expectConfigError(yamlText);
    expect(error.filePath).toBe(CONFIG_PATH);
    expect(error.problems).toHaveLength(1);
    expect(error.problems[0]).toMatch(/^YAML syntax error: /);
    expect(error.message).toContain(CONFIG_PATH);
  });

  it("rejects from loadConfig with the same ConfigError", async () => {
    const { reader } = fakeReader("languages: [python\n");
    await expect(loadConfig({ cwd: CWD, reader, cpuCount: 8 })).rejects.toBeInstanceOf(
      ConfigError,
    );
  });

  it("propagates reader failures other than a missing file", async () => {
    const failure = new Error("EACCES: permission denied");
    const reader: ConfigFileReader = { readTextFile: () => Promise.reject(failure) };
    await expect(loadConfig({ cwd: CWD, reader, cpuCount: 8 })).rejects.toBe(failure);
  });
});

/** Each document has exactly one invalid value, reported at `path`. */
const INVALID_VALUE_CASES = [
  { yamlText: "mutation:\n  min_kill_rate: 1.01", path: "mutation.min_kill_rate" },
  { yamlText: "mutation:\n  min_kill_rate: -0.1", path: "mutation.min_kill_rate" },
  { yamlText: "mutation:\n  max_runtime_seconds: 0", path: "mutation.max_runtime_seconds" },
  { yamlText: "mutation:\n  max_runtime_seconds: 2.5", path: "mutation.max_runtime_seconds" },
  { yamlText: "mutation:\n  concurrency: 0", path: "mutation.concurrency" },
  { yamlText: "mutation:\n  concurrency: -4", path: "mutation.concurrency" },
  { yamlText: "mutation:\n  enabled: yes", path: "mutation.enabled" },
  { yamlText: "mutation:\n  operators: []", path: "mutation.operators" },
  { yamlText: "mutation:\n  operators: [logical_negation, logical_negation]", path: "mutation.operators" },
  { yamlText: "mutation:\n  operators: [bitwise]", path: "mutation.operators.0" },
  { yamlText: "languages: []", path: "languages" },
  { yamlText: "languages: [rust]", path: "languages.0" },
  { yamlText: "languages: [python, python]", path: "languages" },
  { yamlText: "guards:\n  oracle_less_tests: 1", path: "guards.oracle_less_tests" },
  { yamlText: 'base_ref: "   "', path: "base_ref" },
  { yamlText: "base_ref: 42", path: "base_ref" },
];

describe("loadConfig out-of-range and invalid values", () => {
  it.each(INVALID_VALUE_CASES)("reports $path for: $yamlText", ({ yamlText, path: issuePath }) => {
    const error = expectConfigError(yamlText);
    expect(error.problems).toHaveLength(1);
    expect(error.problems[0]).toMatch(new RegExp(`^${issuePath.replaceAll(".", "\\.")}: `));
  });

  it.each([
    { yamlText: "base_reff: origin/main", section: "(root)" },
    { yamlText: "guards:\n  no_console: true", section: "guards" },
    { yamlText: "mutation:\n  timeout: 10", section: "mutation" },
  ])("rejects the unknown key in $section", ({ yamlText, section }) => {
    const [problem] = expectConfigError(yamlText).problems;
    expect(problem?.startsWith(`${section}: `)).toBe(true);
    expect(problem).toMatch(/unrecognized key/i);
  });

  it.each(["- a\n- b\n", "just a string\n", "42\n"])(
    "rejects a document that is not a mapping (%j)",
    (yamlText) => {
      expect(expectConfigError(yamlText).problems[0]).toMatch(/^\(root\): /);
    },
  );

  it("reports every problem at once", () => {
    const error = expectConfigError("languages: []\nmutation:\n  concurrency: 0\n");
    expect(error.problems).toHaveLength(2);
    expect(error.message).toContain("  - languages: ");
    expect(error.message).toContain("  - mutation.concurrency: ");
  });
});
