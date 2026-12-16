import { describe, expect, it } from "vitest";
import { buildSarif, formatSarif, SARIF_SCHEMA_URL } from "../../../src/reporters/sarif-reporter.js";
import { RULE_IDS, type Finding, type GateResult } from "../../../src/types/domain.js";

const error: Finding = {
  ruleId: "VCH001",
  severity: "error",
  message: "Test weakened.",
  path: "tests/a.test.ts",
  line: 12,
  column: 5,
};
const suppressed: Finding = {
  ruleId: "VCH002",
  severity: "suppressed",
  message: "Handler swallows.",
  path: "src/b.ts",
  line: 3,
  suppressionReason: "best effort cleanup",
};

function gate(findings: readonly Finding[]): GateResult {
  return { passed: findings.length === 0, findings, mutantResults: [], killRate: null };
}

describe("buildSarif", () => {
  it("emits the SARIF 2.1.0 envelope", () => {
    const log = buildSarif(gate([]));
    expect(log.$schema).toBe(SARIF_SCHEMA_URL);
    expect(log.version).toBe("2.1.0");
    expect(log.runs).toHaveLength(1);
    expect(log.runs[0].results).toEqual([]);
  });

  it("describes all six rules in the tool driver", () => {
    const { driver } = buildSarif(gate([])).runs[0].tool;
    expect(driver.name).toBe("vouch");
    expect(driver.rules.map((rule) => rule.id)).toEqual([...RULE_IDS]);
  });

  it("maps a finding to a physical location with line and column", () => {
    const [result] = buildSarif(gate([error])).runs[0].results;
    expect(result).toMatchObject({
      ruleId: "VCH001",
      ruleIndex: 0,
      level: "error",
      message: { text: "Test weakened." },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: "tests/a.test.ts" },
            region: { startLine: 12, startColumn: 5 },
          },
        },
      ],
    });
    expect(result?.suppressions).toBeUndefined();
  });

});

describe("buildSarif suppressions", () => {
  it("defaults the column to 1 and records suppressions in source", () => {
    const [result] = buildSarif(gate([suppressed])).runs[0].results;
    expect(result?.locations[0].physicalLocation.region.startColumn).toBe(1);
    expect(result?.ruleIndex).toBe(1);
    expect(result?.suppressions).toEqual([{ kind: "inSource", justification: "best effort cleanup" }]);
  });
});

describe("formatSarif", () => {
  it("produces JSON that round-trips to the same log", () => {
    const result = gate([error, suppressed]);
    expect(JSON.parse(formatSarif(result))).toEqual(JSON.parse(JSON.stringify(buildSarif(result))));
  });
});
