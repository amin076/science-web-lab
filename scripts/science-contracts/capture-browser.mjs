// Real browser integration against a loopback-only app. No screenshots or host permissions.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const base = new URL(process.env.ESBIKO_TEST_BASE_URL || "http://127.0.0.1:4173");
assert(["127.0.0.1","localhost","[::1]"].includes(base.hostname) && base.protocol === "http:");
const id = "physics.mechanics.simple-pendulum";
const folder = process.env.CAPTURE_OUT || "artifacts/science-capture";
mkdirSync(folder, {recursive:true});
const browser = await chromium.launch({ headless:true });
const report = { id, browser: browser.version(), downloads: [], errors: [], localFailures: [], ok: false };
try {
  const page = await browser.newPage({
    viewport: {width:1366,height:840}, serviceWorkers:"block", acceptDownloads:true,
  });
  page.setDefaultTimeout(30000);
  page.on("pageerror", e => report.errors.push(e.message));
  page.on("response", r => {
    const url = new URL(r.url());
    if (url.origin === base.origin && r.status() >= 400) report.localFailures.push([url.pathname, r.status()]);
  });
  await page.route("**/*", r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await page.addInitScript(() => {
    const native = HTMLCanvasElement.prototype.captureStream;
    window.streamsObserved = [];
    HTMLCanvasElement.prototype.captureStream = function (...args) {
      const result = Reflect.apply(native, this, args);
      window.streamsObserved.push(result);
      return result;
    };
  });
  const button = name => page.getByTestId("lab-capture-" + name);
  async function download(key, name) {
    const [file] = await Promise.all([page.waitForEvent("download"), button(key).click()]);
    assert.equal(await file.failure(), null);
    const bytes = readFileSync(await file.path());
    const filename = file.suggestedFilename();
    assert(filename.startsWith(id + "-"));
    report.downloads.push({ filename, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
    const ext = filename.split(".").pop();
    assert(["png","webm","mp4","json"].includes(ext));
    await file.saveAs(join(folder, name + "." + ext));
    return { bytes, ext, filename };
  }
  async function verifyMedia(kind) {
    const media = await download("save", kind);
    const meta = JSON.parse((await download("details", kind + "-data")).bytes.toString("utf8"));
    assert.equal(meta.id, id);
    assert.equal(meta.file, media.filename);
    assert.equal(meta.bytes, media.bytes.length);
    assert.equal(meta.audio, false);
    assert.equal(meta.source, "canvas-only");
    assert(meta.width > 100 && meta.height > 100);
    assert(meta.bytes > 1000);
    if (kind === "image") {
      assert.equal(media.ext,"png");
      assert.equal(media.bytes.subarray(0,8).toString("hex"), "89504e470d0a1a0a");
      assert.equal(media.bytes.readUInt32BE(16), meta.width);
      assert.equal(media.bytes.readUInt32BE(20), meta.height);
    } else {
      assert(["webm","mp4"].includes(media.ext) && meta.elapsedWallMs > 700);
      if (media.ext === "webm") assert.equal(media.bytes.subarray(0,4).toString("hex"),"1a45dfa3");
      else assert.equal(media.bytes.toString("ascii",4,8),"ftyp");
    }
    return meta;
  }
  await page.goto(new URL("/experiments/" + id + "/run?embed=mcp-app&mcp.lengthM=1&mcp.entryAngle=60", base).href,
    { waitUntil:"domcontentloaded" });
  await page.getByRole("button",{ name:"SIMULATE", exact:true }).click();
  await page.locator("[data-lab-guide]").first().click();
  await page.locator("[data-lab-capture]").first().click();
  await button("image").click();
  const preview = page.getByTestId("lab-capture").locator("img");
  await preview.waitFor();
  report.imageColors = await preview.evaluate(async image => {
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 192; canvas.height = 128;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image,0,0,192,128);
    return new Set(new Uint32Array(ctx.getImageData(0,0,192,128).data.buffer)).size;
  });
  assert(report.imageColors > 4);
  report.image = await verifyMedia("image");
  await button("start").focus();
  await page.keyboard.press("Enter");
  await button("stop").waitFor();
  await page.waitForTimeout(1600);
  await button("stop").click();
  const video = button("video");
  await video.waitFor();
  report.video = await verifyMedia("video");
  report.playback = await video.evaluate(async el => {
    el.muted = true;
    await el.play();
    const times = [], start = performance.now();
    while (performance.now() - start < 6000 && !el.ended && (times.length < 2 || times.at(-1) < .2)) {
      await new Promise(r => setTimeout(r, 75));
      if (el.currentTime !== times.at(-1)) times.push(el.currentTime);
    }
    el.pause();
    return { times, frames: el.getVideoPlaybackQuality().totalVideoFrames,
      width: el.videoWidth, height: el.videoHeight, error: el.error?.message || null };
  });
  assert.equal(report.playback.error,null);
  assert(report.playback.width > 100 && report.playback.height > 100);
  assert(report.playback.times.length > 1 && report.playback.times.at(-1) > .1 && report.playback.frames > 1);
  report.streams = await page.evaluate(() => window.streamsObserved.map(stream =>
    stream.getTracks().map(track => ({ kind: track.kind, state: track.readyState }))));
  assert(report.streams.length >= 1 && report.streams.every(s => s.length === 1 && s[0].kind === "video" && s[0].state === "ended"));
  await page.getByTestId("lab-capture").getByRole("button", {name:"Discard"}).click();
  assert.equal(await video.count(), 0);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.localFailures, []);
  report.ok = true;
  console.log("CAPTURE PASS", report.image.bytes, "PNG bytes,", report.video.bytes, "video bytes,", report.playback.frames, "frames");
} catch (e) {
  report.failure = String(e).slice(0, 700);
  throw e;
} finally {
  writeFileSync(join(folder, "capture.json"), JSON.stringify(report, null, 2) + "\n");
  await browser.close();
}
