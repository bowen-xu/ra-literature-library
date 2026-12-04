import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {expect, it} from "vitest";
import {BACKEND_WRITE_OPERATIONS} from "./literatureRuntime";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = (relative: string): string => readFileSync(path.resolve(here, relative), "utf8");

it("requests a request id for exactly the write operations the backend declares", () => {
  const declaration = source("../../backend/src/plugin-data-declaration.mts");
  const start = declaration.indexOf("export const LITERATURE_BACKEND_OPERATIONS");
  const table = declaration.slice(start, declaration.indexOf("];", start));
  const entries = [...table.matchAll(/\{name:\s*'(\w+)',\s*capability:\s*\w+,\s*access:\s*'(\w+)'\}/gu)];
  // An entry the pattern does not recognise must not drop out of the comparison.
  expect(entries).toHaveLength([...table.matchAll(/\bname:\s*'/gu)].length);
  const declared = new Set(entries.filter(([, , access]) => access === "write").map(([, name]) => name));
  expect(BACKEND_WRITE_OPERATIONS).toEqual(declared);
});

function sources(directory: string): string[] {
  return readdirSync(directory, {withFileTypes: true}).flatMap((entry) => {
    const child = path.join(directory, entry.name);
    if (entry.isDirectory()) return sources(child);
    return /\.(ts|tsx)$/u.test(child) && !/\.(test|spec)\./u.test(child) && !child.endsWith("testSupport.ts") ? [child] : [];
  });
}

it("sends every plugin operation through the one adapter that attaches request ids", () => {
  const root = path.resolve(here, "..");
  const senders = sources(root)
    .filter((file) => /\btransport\.request\b/u.test(readFileSync(file, "utf8")))
    .map((file) => path.relative(root, file));
  expect(senders).toEqual(["services/literatureRuntime.ts"]);
});
