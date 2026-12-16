import pkg from "../../package.json" with { type: "json" };
import { RULE_IDS, type Finding, type GateResult, type RuleId } from "../types/domain.js";
import { RULE_METADATA } from "./rule-metadata.js";

/** SARIF 2.1.0 JSON schema URL. */
export const SARIF_SCHEMA_URL = "https://json.schemastore.org/sarif-2.1.0.json";

/** The subset of SARIF 2.1.0 that vouch emits. */
export interface SarifLog {
  readonly $schema: string;
  readonly version: "2.1.0";
  readonly runs: readonly [SarifRun];
}

interface SarifRun {
  readonly tool: { readonly driver: SarifDriver };
  readonly results: readonly SarifResult[];
}

interface SarifDriver {
  readonly name: string;
  readonly version: string;
  readonly informationUri?: string;
  readonly rules: readonly SarifRule[];
}

interface SarifRule {
  readonly id: RuleId;
  readonly name: string;
  readonly shortDescription: { readonly text: string };
  readonly help: { readonly text: string };
  readonly defaultConfiguration: { readonly level: "error" };
}

/** One SARIF result; suppressed findings carry an `inSource` suppression. */
export interface SarifResult {
  readonly ruleId: RuleId;
  readonly ruleIndex: number;
  readonly level: "error";
  readonly message: { readonly text: string };
  readonly locations: readonly [SarifLocation];
  readonly suppressions?: readonly [{ readonly kind: "inSource"; readonly justification: string }];
}

interface SarifLocation {
  readonly physicalLocation: {
    readonly artifactLocation: { readonly uri: string; readonly uriBaseId: "%SRCROOT%" };
    readonly region: { readonly startLine: number; readonly startColumn: number };
  };
}

function toRule(id: RuleId): SarifRule {
  const meta = RULE_METADATA[id];
  return {
    id,
    name: meta.name.replaceAll(" ", ""),
    shortDescription: { text: meta.description },
    help: { text: meta.help },
    defaultConfiguration: { level: "error" },
  };
}

function toResult(finding: Finding): SarifResult {
  const location: SarifLocation = {
    physicalLocation: {
      artifactLocation: { uri: finding.path, uriBaseId: "%SRCROOT%" },
      region: { startLine: finding.line, startColumn: finding.column ?? 1 },
    },
  };
  const base = {
    ruleId: finding.ruleId,
    ruleIndex: RULE_IDS.indexOf(finding.ruleId),
    level: "error",
    message: { text: finding.message },
    locations: [location],
  } as const;
  if (finding.severity !== "suppressed") return base;
  const justification = finding.suppressionReason ?? "";
  return { ...base, suppressions: [{ kind: "inSource", justification }] };
}

/** Builds a SARIF 2.1.0 log containing every vouch rule and every finding. */
export function buildSarif(result: GateResult): SarifLog {
  const driver: SarifDriver = {
    name: "vouch",
    version: pkg.version,
    rules: RULE_IDS.map(toRule),
  };
  return {
    $schema: SARIF_SCHEMA_URL,
    version: "2.1.0",
    runs: [{ tool: { driver }, results: result.findings.map(toResult) }],
  };
}

/** Serializes {@link buildSarif} as pretty-printed JSON. */
export function formatSarif(result: GateResult): string {
  return `${JSON.stringify(buildSarif(result), null, 2)}\n`;
}
