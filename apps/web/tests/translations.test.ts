import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, it } from "vitest";
import { AR as ar } from "../src/shared/i18n/ar";
import { KNOWN_CHANNELS } from "@aou/shared";
import { NAV } from "../src/app/navigation";
import { workflowStages } from "../src/features/posts/generation/model";

it("provides Arabic for every literal interface translation key and preserves placeholders", () => {
  const root = fileURLToPath(new URL("../src/", import.meta.url));
  const missing = new Set<string>();
  for (const key of [...KNOWN_CHANNELS, ...NAV.map(item => item.label), ...workflowStages(null, null).map(item => item.label), "Round 1", "Round 2", "Round 3", "Write a brief of at least 3 characters and choose a platform from your strategy."]) if (!ar[key]) missing.add(key);
  for (const relative of readdirSync(root, { recursive: true }) as string[]) {
    if (!/\.tsx?$/.test(relative)) continue;
    const source = ts.createSourceFile(relative, readFileSync(`${root}/${relative}`, "utf8"), ts.ScriptTarget.Latest, true);
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && ["tx", "translate"].includes(node.expression.getText(source))) {
        const key = node.arguments[0];
        if (key && ts.isStringLiteral(key) && /[a-z]{2}/i.test(key.text) && !ar[key.text]) missing.add(key.text);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  expect([...missing]).toEqual([]);
  for (const [key, value] of Object.entries(ar)) {
    const placeholders = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(m => m[0]).sort();
    expect(placeholders(value), key).toEqual(placeholders(key));
  }
});
