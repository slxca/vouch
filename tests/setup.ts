import path from "node:path";
import { initParser } from "../src/ast/parser.js";

const WASM_DIR = path.resolve(import.meta.dirname, "../node_modules/@vscode/tree-sitter-wasm/wasm");

// Top-level await: some test files parse during collection, before any hook runs.
await initParser(WASM_DIR, path.resolve(import.meta.dirname, "../node_modules/web-tree-sitter"));
