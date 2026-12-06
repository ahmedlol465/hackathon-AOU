import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { execFileSync } from "node:child_process";

const root = await fs.realpath(fileURLToPath(new URL("..", import.meta.url)));
const targets = [
  "apps/api/dist", "apps/web/dist", "apps/web/dist-types", "packages/shared/dist",
  "apps/api/tsconfig.tsbuildinfo", "apps/web/tsconfig.tsbuildinfo", "packages/shared/tsconfig.tsbuildinfo",
  "node_modules/.cache/aou",
];
const contained = (target) => {
  const relative = path.relative(root, target);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) throw new Error(`Refusing path outside workspace: ${target}`);
};
// Preflight ALL targets before removing anything. Never remove tracked files or links.
const tracked = execFileSync("git", ["ls-files", "--", ...targets], { cwd: root, encoding: "utf8" }).trim();
if (tracked) throw new Error(`Generated-output targets contain tracked files:\n${tracked}`);
const verified = [];
for (const target of targets) {
  const resolved = path.resolve(root, target);
  contained(resolved);
  let stat;
  try { stat = await fs.lstat(resolved); }
  catch (e) { if (e.code === "ENOENT") continue; throw e; }
  if (stat.isSymbolicLink()) throw new Error(`Refusing symbolic link: ${target}`);
  contained(await fs.realpath(resolved));
  verified.push(resolved);
}
for (const target of verified) await fs.rm(target, { recursive: true, force: true });
process.stdout.write(`Removed ${verified.length} generated output/cache paths. Source and .env were not touched.\n`);
