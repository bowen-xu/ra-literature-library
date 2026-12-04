import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {expect, it} from "vitest";
import {BACKEND_WRITE_OPERATIONS} from "./literatureRuntime";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = (relative: string): string => readFileSync(path.resolve(here, relative), "utf8");

/** Every operation the backend declares, with the capability declaring it. */
function declaredOperations(): Map<string, string> {
  const declaration = source("../../backend/src/plugin-data-declaration.mts");
  const start = declaration.indexOf("export const LITERATURE_BACKEND_OPERATIONS");
  const table = declaration.slice(start, declaration.indexOf("];", start));
  const entries = [...table.matchAll(/\{name:\s*'(\w+)',\s*capability:\s*(\w+),\s*access:\s*'(\w+)'\}/gu)];
  // An entry the pattern does not recognise must not drop out of the comparison.
  expect(entries).toHaveLength([...table.matchAll(/\bname:\s*'/gu)].length);
  const capabilities = new Map([...declaration.matchAll(/const ([A-Z_]+_CAPABILITY) = '([^']+)'/gu)].map(([, name, id]) => [name!, id!]));
  const declared = new Map<string, string>();
  for (const [, name, capability] of entries) {
    const id = capabilities.get(capability!);
    expect(id, capability).toBeTypeOf("string");
    declared.set(name!, id!);
  }
  return declared;
}

it("requests a request id for exactly the write operations the backend declares", () => {
  const declaration = source("../../backend/src/plugin-data-declaration.mts");
  const start = declaration.indexOf("export const LITERATURE_BACKEND_OPERATIONS");
  const table = declaration.slice(start, declaration.indexOf("];", start));
  const declared = new Set([...table.matchAll(/\{name:\s*'(\w+)',\s*capability:\s*\w+,\s*access:\s*'write'\}/gu)].map(([, name]) => name));
  expect(BACKEND_WRITE_OPERATIONS).toEqual(declared);
});

/** Top-level arguments of a call that opens at `open`, with strings kept whole. */
function argumentsOf(text: string, open: number): string[] {
  const parts: string[] = [];
  let depth = 0, current = "", quote = "";
  for (let index = open + 1; index < text.length; index += 1) {
    const character = text[index]!;
    if (quote !== "") {
      if (character === "\\") {current += text.slice(index, index + 2); index += 1; continue;}
      if (character === quote) quote = "";
    } else if (character === '"' || character === "'" || character === "`") quote = character;
    else if ("([{".includes(character)) depth += 1;
    else if (")]}".includes(character)) {if (depth === 0) {parts.push(current.trim()); return parts;} depth -= 1;}
    else if (character === "," && depth === 0) {parts.push(current.trim()); current = ""; continue;}
    current += character;
  }
  throw new Error("unbalanced call");
}

/** The adapter's own requests as `capability/operation`, one per `call(...)`. */
function requestedOperations(): Set<string> {
  const text = source("./literatureRuntime.ts");
  const requested = new Set<string>();
  for (const match of text.matchAll(/(?<![\w.])call(?=<|\()/gu)) {
    let open = match.index! + match[0].length;
    if (text[open] === "<") {
      // Skip the generic argument list: nested `<` and `>` only.
      let depth = 0;
      for (; open < text.length; open += 1) {
        if (text[open] === "<") depth += 1;
        else if (text[open] === ">" && --depth === 0) break;
      }
      open += 1;
    }
    const [capability, operation] = argumentsOf(text, open);
    if (capability === "METADATA.capability" && operation === "METADATA.operation")
      requested.add("literature.metadata/apply_runtime_literature_metadata");
    else if (capability?.startsWith('"') && operation?.startsWith('"'))
      requested.add(`${capability.slice(1, -1)}/${operation.slice(1, -1)}`);
    else if (capability?.startsWith("[") && operation?.startsWith('"')) {
      // A list names the declaring capability first and further ones it also needs.
      requested.add(`${/"([^"]+)"/u.exec(capability)![1]}/${operation!.slice(1, -1)}`);
    }
  }
  // An operation named in the adapter must have been recognised as a request,
  // otherwise a call the patterns above miss would drop out of the comparison.
  const named = new Set([...text.matchAll(/"([a-z]+_runtime_[a-z_]+)"/gu)].map(([, operation]) => operation!));
  expect([...named].filter((operation) => ![...requested].some((pair) => pair.endsWith(`/${operation}`)))).toEqual([]);
  return requested;
}

/** Requests that no backend serves yet. They lost their Core command route when
 * the transport's command fallback was removed (Core 4f4626f9) and still have to
 * be migrated into this package's backend; until then each fails with
 * `plugin_operation_unavailable`. Remove an entry once its operation is declared. */
const NOT_YET_IN_THE_BACKEND = new Set([
  "literature.concepts/analyze_runtime_concept_evolution",
  "literature.concepts/analyze_runtime_shared_foundations",
  "literature.concepts/apply_runtime_concept_identity",
  "literature.concepts/get_runtime_concept_algorithm_run",
  "literature.concepts/list_runtime_definition_claims",
  "literature.concepts/list_runtime_relation_assertions",
  "literature.concepts/list_runtime_research_object_revisions",
  "literature.concepts/save_runtime_definition_claim",
  "literature.concepts/save_runtime_relation_assertion",
  "literature.concepts/search_runtime_relation_nodes",
  "literature.research-export/cancel_runtime_research_export",
  "literature.research-export/export_runtime_research_knowledge",
]);

it("requests every operation under a capability the backend declares it under", () => {
  const declared = declaredOperations();
  const unserved = [...requestedOperations()].filter((pair) => {
    const [capability, operation] = pair.split("/");
    return declared.get(operation!) !== capability;
  }).sort();
  expect(unserved).toEqual([...NOT_YET_IN_THE_BACKEND].sort());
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
