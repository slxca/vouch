import { cpSync, mkdirSync } from "node:fs";
import { defineConfig } from "tsup";

const GRAMMARS_DIR = "node_modules/@vscode/tree-sitter-wasm/wasm";
const RUNTIME_WASM = "node_modules/web-tree-sitter/web-tree-sitter.wasm";
const BUNDLED_GRAMMARS = ["typescript", "tsx", "python"];

/** Copies the WASM runtime and grammars next to the bundle, so npx needs no native build. */
function copyWasm(): void {
  mkdirSync("dist/wasm", { recursive: true });
  cpSync(RUNTIME_WASM, "dist/wasm/web-tree-sitter.wasm");
  for (const name of BUNDLED_GRAMMARS) {
    cpSync(`${GRAMMARS_DIR}/tree-sitter-${name}.wasm`, `dist/wasm/tree-sitter-${name}.wasm`);
  }
}

export default defineConfig({
  entry: { "cli/index": "src/cli/index.ts" },
  format: ["esm"],
  clean: true,
  onSuccess: async () => copyWasm(),
});
