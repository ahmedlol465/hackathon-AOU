import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("..", import.meta.url));
const roots = ["apps/api/src", "apps/web/src", "packages/shared/src"];
const violations = [];
function inspect(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) { inspect(file); continue; }
    const relative = path.relative(root, file);
    if (/\.(js|js\.map|tsbuildinfo|test\.tsx?)$/.test(file) || (file.endsWith(".d.ts") && !file.endsWith("vite-env.d.ts"))) violations.push(`Generated/test file in source: ${relative}`);
    if (!/\.tsx?$/.test(file)) continue;
    const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    function visit(node) {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        const specifier = node.moduleSpecifier.text;
        const target = path.resolve(path.dirname(file), specifier);
        if (specifier.startsWith(".") && /(^|[\\/])(tests|e2e)([\\/]|$)/.test(path.relative(root, target))) violations.push(`Source imports test code: ${relative}`);
        const normalized = relative.replaceAll(path.sep, "/");
        const resolved = path.relative(root, target).replaceAll(path.sep, "/");
        if (/apps\/api\/src\/modules\/[^/]+\/[^/]+\.router\.ts$/.test(normalized) && /(\/storage\/|\/providers\/|\/jobs\/|\/ai\/)/.test(resolved)) violations.push(`Router imports data/AI infrastructure instead of its service: ${relative}`);
        if (normalized.endsWith(".service.ts") && (specifier === "express" || /\/http\//.test(resolved))) violations.push(`Service imports HTTP transport: ${relative}`);
        if (normalized.startsWith("apps/web/src/shared/") && /apps\/web\/src\/(features|app)\//.test(resolved)) violations.push(`Shared frontend code imports an app/feature: ${relative}`);
        const ownFeature = normalized.match(/^apps\/web\/src\/features\/([^/]+)\//)?.[1];
        const otherFeature = resolved.match(/^apps\/web\/src\/features\/([^/]+)(?:\/|$)/)?.[1];
        if (ownFeature && resolved.startsWith("apps/web/src/app/")) violations.push(`Frontend feature imports the app layer: ${relative}`);
        if (ownFeature && otherFeature && ownFeature !== otherFeature && resolved !== `apps/web/src/features/${otherFeature}` && !resolved.endsWith("/index") && !resolved.endsWith(`/${otherFeature}.api`)) violations.push(`Feature imports another feature's private file: ${relative}`);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
}
for (const directory of roots) inspect(path.join(root, directory));
if (violations.length) {
  process.stderr.write(`${violations.join("\n")}\n`);
  process.exitCode = 1;
} else process.stdout.write("Structure verified: clean source, isolated tests, thin backend routers and frontend feature boundaries.\n");
