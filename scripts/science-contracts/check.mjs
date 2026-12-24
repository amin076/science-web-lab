#!/usr/bin/env node
import { parseArgs } from "node:util";
import { join } from "node:path";
import { folder, loadProfiles, read, verifyCatalog } from "./validate.mjs";
import { mutationTests } from "./test.mjs";

try {
  const { values } = parseArgs({ options: {
    catalog: { type: "string", default: join(folder, "../functions/api/data/platformCatalog.generated.json") },
    require: { type: "string", multiple: true, default: [] },
    test: { type: "boolean" },
    json: { type: "boolean" }
  }});
  const docs = loadProfiles();
  const legacy = read(join(folder, "legacy.json"));
  const catalog = read(values.catalog);
  const { verified, warnings } = verifyCatalog(catalog, docs, legacy, values.require);
  const rejected = values.test ? mutationTests(catalog, docs, legacy) : null;
  const result = { ok: true, catalogSize: catalog.length, verified, warnings, rejected };
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else {
    for (const { id, cases } of verified) console.log("MODEL PASS", id, cases.length, "cases + defaults");
    if (rejected) console.log("MUTATION PASS", rejected.length, "invalid inputs rejected");
    if (warnings.length) console.warn("LEGACY WARNING", warnings.length, "without v1 model profiles:", warnings.join(", "));
  }
} catch (error) {
  if (process.argv.includes("--json")) console.log(JSON.stringify({ ok: false, error: error.message }));
  else console.error("SCIENCE CONTRACT FAILURE", error.message);
  process.exitCode = 1;
}
