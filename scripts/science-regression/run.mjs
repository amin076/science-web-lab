// Node 24. This suite never starts a server, deploys or uses the network.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(process.argv[2] || resolve(here, "../.."));
const suites = ["core", "circuits", "pendulum", "waves", "mechanics", "astro", "focus", "senses"];
let passed = 0;
for (const suite of suites) {
  const {status, error, stderr, stdout} = spawnSync(process.execPath,
    [resolve(here, suite + ".mjs"), root], { encoding: "utf8", timeout: 90000 });
  const ok = !error && status===0;
  if (ok) passed++;
  console.log((ok?"PASS ":"FAIL ") + suite);
  if (stdout?.includes("SKIP")) console.log(stdout.split("\n").filter(s=>s.startsWith("SKIP")).join("\n"));
  if (!ok || process.env.ESBIKO_SCIENCE_VERBOSE === "1") {
    console.log((stdout || "").slice(-6000));
    if (error || stderr) console.error(error || stderr.slice(-1800));
  }
}
console.log(passed + "/" + suites.length + " scientific regression suites passed. Browser checks run separately.");
if (passed !== suites.length) process.exitCode = 1;
