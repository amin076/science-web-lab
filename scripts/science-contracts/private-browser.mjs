// Probe a local, signed-out build. Block any external requests before they leave,
// fail on attempted telemetry even when a local CSP also blocks them.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = new URL(process.env.ESBIKO_TEST_BASE_URL || "http://127.0.0.1:4173");
assert(["127.0.0.1","localhost","[::1]"].includes(base.hostname) && base.protocol === "http:");
const query = process.argv.includes("--build") ? "" : "?labPrivate=1";
const browser = await chromium.launch({headless:true});
const evidence = { mode:query ? "private URL" : "private build", browser:browser.version(), pages:[] };
try {
  for (const path of ["/experiments", "/experiments/physics.mechanics.simple-pendulum/run"]) {
    const page = await browser.newPage({serviceWorkers:"block"});
    const report = {path, external:[], errors:[]};
    evidence.pages.push(report);
    page.on("pageerror",e=>report.errors.push(e.name));
    await page.route("**/*", r => {
      const url = new URL(r.request().url());
      if (url.origin === base.origin || ["data:","blob:"].includes(url.protocol)) return r.continue();
      report.external.push(url.hostname);
      return r.abort();
    });
    await page.routeWebSocket("**/*", socket => {
      const url = new URL(socket.url());
      if (url.host !== base.host) report.external.push(url.hostname);
      return socket.close();
    });
    await page.addInitScript(()=>{
      window.blockedByPolicy = [];
      document.addEventListener("securitypolicyviolation", e=>{
        if (/^https?:/i.test(e.blockedURI)) {
          const url = new URL(e.blockedURI);
          if (url.origin !== location.origin) window.blockedByPolicy.push(url.hostname);
        }
      });
    });
    await page.goto(base.origin + path + query, {waitUntil:"domcontentloaded"});
    if (path.endsWith("/run")) await page.locator("canvas").first().waitFor({state:"visible"});
    else await page.waitForFunction(()=>document.body.innerText.length>100);
    await page.waitForTimeout(1600);
    report.blockedByPolicy = await page.evaluate(()=>window.blockedByPolicy);
    report.trackers = await page.evaluate(()=>["gtag","clarity","dataLayer"].filter(k=>k in window));
    await page.close();
    assert.deepEqual(report.external,[]);
    assert.deepEqual(report.blockedByPolicy,[]);
    assert.deepEqual(report.trackers,[]);
    assert.deepEqual(report.errors,[]);
  }
  evidence.ok = true;
} finally {
  console.log(JSON.stringify(evidence,null,2));
  await browser.close();
}
