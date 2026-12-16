import { execFileSync } from "node:child_process";
import path from "node:path";

/** Builds the real CLI bundle once, so integration tests run `dist/cli/index.js`. */
export default function buildCli(): void {
  const root = path.resolve(import.meta.dirname, "../..");
  execFileSync("npx", ["tsup", "--silent"], { cwd: root, stdio: "inherit" });
}
