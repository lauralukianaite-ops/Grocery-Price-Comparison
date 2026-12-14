import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const source = fileURLToPath(new URL("../src/", import.meta.url));
const features = join(source, "features");
const allowed = {
  basket: new Set(["catalog", "location"]),
  catalog: new Set(["location"]),
  location: new Set(),
};

async function* modules(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* modules(path);
    else if (/\.[cm]?[jt]sx?$/.test(entry.name)) yield path;
  }
}

test("catalog, basket, and location dependencies stay one-way", async () => {
  const violations = [];
  for (const [feature, dependencies] of Object.entries(allowed)) {
    for await (const path of modules(join(features, feature))) {
      const code = await readFile(path, "utf8");
      for (const [, specifier] of code.matchAll(/\b(?:from\s+|import\s*(?:\(\s*)?)["']([^"']+)["']/g)) {
        const target = specifier.startsWith("@/")
          ? resolve(source, specifier.slice(2))
          : specifier.startsWith(".") ? resolve(dirname(path), specifier) : null;
        if (!target) continue;

        const [dependency] = relative(features, target).split(sep);
        if (Object.hasOwn(allowed, dependency) && dependency !== feature && !dependencies.has(dependency)) {
          violations.push(`${relative(source, path)} imports ${specifier}`);
        }
      }
    }
  }
  assert.deepEqual(violations, [], "Compose basket actions at the page boundary.");
});
