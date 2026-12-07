import { readFile } from "node:fs/promises";
import { compareAudiences } from "../apps/api/src/modules/evaluation/compare.js";

try {
  const path = process.argv[2];
  if (!path) throw new Error("Usage: npm run evaluate:audience -- path/to/ratings.json");
  process.stdout.write(`${JSON.stringify(compareAudiences(JSON.parse(await readFile(path, "utf8"))), null, 2)}\n`);
} catch (e) {
  process.stderr.write(`Audience comparison: ${(e as Error).message}\n`);
  process.exitCode = 1;
}
