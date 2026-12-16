import { classifyFile } from "../git/classifier.js";
import type { SupportedLanguage } from "../types/domain.js";

/** The language of a TS/JS or Python path, or `null` for any other file. */
export function languageOfPath(path: string): SupportedLanguage | null {
  const fileClass = classifyFile(path);
  if (fileClass === "ts-test" || fileClass === "ts-prod") return "typescript";
  if (fileClass === "py-test" || fileClass === "py-prod") return "python";
  return null;
}
