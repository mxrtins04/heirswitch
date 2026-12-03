import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const [packed] = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { encoding: "utf8" }));
const paths = packed.files.map(({ path }) => path);
const entrypoints = [manifest.main, manifest.types, manifest.bin["stellar-recovery"]].map((entry) => entry.replace(/^\.\//, ""));
for (const path of ["README.md", "CHANGELOG.md", "LICENSE", "package.json", ...entrypoints]) {
  assert.ok(paths.includes(path), `Missing package entry ${path}`);
}
for (const path of paths) {
  assert.ok(/^(dist\/src\/[\w-]+\.(js|js\.map|d\.ts)|README\.md|CHANGELOG\.md|package\.json|LICENSE[^/]*)$/.test(path),
    `Unexpected package entry ${path}`);
}
assert.equal(manifest.license, "Apache-2.0");
assert.equal(manifest.private, true);
assert.match(readFileSync(entrypoints[2], "utf8"), /^#!\/usr\/bin\/env node\r?\n/);
console.log(`Package allowlist verified for ${paths.length} files`);
