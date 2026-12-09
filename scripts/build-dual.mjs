import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
mkdirSync(resolve(root, "dist/cjs"), { recursive: true });
mkdirSync(resolve(root, "dist/esm"), { recursive: true });

writeFileSync(
  resolve(root, "dist/cjs/package.json"),
  JSON.stringify({ type: "commonjs" }, null, 2) + "\n",
  "utf8"
);

writeFileSync(
  resolve(root, "dist/esm/package.json"),
  JSON.stringify({ type: "module" }, null, 2) + "\n",
  "utf8"
);

try {
  chmodSync(resolve(root, "dist/esm/cli.js"), 0o755);
} catch {
  // Ignore if cli.js is not present.
}
