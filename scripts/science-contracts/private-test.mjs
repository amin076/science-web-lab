// Offline unit tests. Evaluate the actual service modules with in-memory spies.
// No project build, browser, account, network access or Firebase credentials required.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";

const results = [];
async function run(name, buildFlag, initialQuery, currentQuery, expectPrivate) {
  const calls = [];
  const env = { VITE_ESBIKO_PRIVATE_LAB: buildFlag, VITE_GA_MEASUREMENT_ID: "test-placeholder" };
  const window = { location: { hostname: "test.invalid", search: initialQuery } };
  const signal = key => () => calls.push(key);
  const providers = {
    "react-ga4": { initialize: signal("analytics"), send: signal("page"), event: signal("event") },
    "@microsoft/clarity": { init: signal("clarity") },
    "@/firebaseConfig": {db:{}},
    "firebase/firestore": {
      doc: signal("doc"), updateDoc: signal("increment"), setDoc: signal("create"),
      increment: () => 1, serverTimestamp: () => 0, collection: signal("collection"),
      orderBy: () => 1, limit: () => 1, query: () => 1,
      getDocs: () => { calls.push("read"); return {docs:[{id:"demo"}]}; },
    },
  };
  function load(name) {
    const source = readFileSync(new URL("../../src/" + name + ".js", import.meta.url), "utf8");
    const compiled = transformSync(source, {
      target: "node22", format: "cjs", define: { "import.meta.env": JSON.stringify(env) },
    }).code;
    const module = {exports:{}};
    runInNewContext(compiled, {
      module, window, URLSearchParams, navigator: {webdriver:false}, console:{log(){},warn(){}},
      require(dep) {
        assert(Object.hasOwn(providers,dep), "Unexpected import " + dep);
        return providers[dep];
      },
    }, {filename:name, timeout:2000});
    return module.exports;
  }
  const policy = load("platform/lab/private");
  providers["../platform/lab/private.js"] = policy;
  const analytics = load("services/analytics");
  const stats = load("services/experimentStats");
  const clarity = load("services/clarity");
  window.location.search = currentQuery;
  assert.equal(policy.isPrivateLab(), expectPrivate);
  analytics.initAnalytics();
  clarity.initClarity();
  analytics.trackPageView("/demo");
  analytics.trackEvent("test");
  await stats.trackExperimentView("demo");
  const popular = await stats.getPopularExperimentIds(3);
  assert.deepEqual(Array.from(popular), expectPrivate ? [] : ["demo"]);
  assert.deepEqual(calls, expectPrivate ? [] :
    ["analytics","clarity","page","event","doc","increment","collection","read"]);
  results.push({ name, private: expectPrivate, observedCalls: calls });
}
await run("normal", undefined, "", "", false);
await run("explicit off", "0", "?labPrivate=0", "?labPrivate=0", false);
await run("unrelated parameter", undefined, "?other=labPrivate%3D1", "", false);
await run("private build", "1", "", "", true);
await run("URL cannot override build", "1", "?labPrivate=0", "?labPrivate=0", true);
await run("private query", undefined, "?embed=mcp-app&labPrivate=1", "?labPrivate=1", true);
await run("query removed by navigation", "0", "?labPrivate=1", "", true);
await run("duplicate query", "0", "?labPrivate=0&labPrivate=1", "", true);
await run("new private route", undefined, "", "?labPrivate=1", true);
console.log(JSON.stringify({ ok: true, results }, null, 2));
