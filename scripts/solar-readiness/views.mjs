import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";
const origin=new URL(process.env.ESBIKO_TEST_BASE_URL || "http://127.0.0.1:4173");
assert(origin.protocol==="http:" && ["localhost","127.0.0.1","[::1]"].includes(origin.hostname));
const report=[];
const browser=await chromium.launch({headless:true,
  args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--enable-webgl"]});
const simulations=[
  ["physics.mechanics.simple-pendulum",false],
  ["physics.mechanics.gyroscope",true],
  ["astronomy.space.solar-system",true],
  ["astronomy.space.solar-system-v2",true],
];
try {
  for (const [id,three] of simulations) {
    if (process.argv.length>2 && !process.argv.slice(2).includes(id))continue;
    const page=await browser.newPage({viewport:{width:960,height:720},serviceWorkers:"block",hasTouch:true});
    page.setDefaultTimeout(40000);
    const row={id,pass:false,errors:[]};
    report.push(row);
    try {
      page.on("pageerror",e=>row.errors.push(e.message.slice(0,200)));
      await page.route("**/*",r=>new URL(r.request().url()).origin===origin.origin?r.continue():r.abort());
      await page.routeWebSocket("**/*",ws=>ws.close());
      const path="/experiments/"+id+"/run?embed=mcp-app"+(id.startsWith("astronomy")?"&mcp.speed=0&mcp.focusTarget=system&mcp.showLabels=false&mcp.showOrbits=false&mcp.showTrails=false&mcp.showStars=false":"");
      await page.goto(new URL(path,origin).href,{waitUntil:"domcontentloaded"});
      await page.locator("canvas").first().waitFor({state:"visible"});
      await page.locator("[data-lab-guide]").first().tap();
      await page.locator("[data-lab-view]").first().tap();
      if (three) {
        const panel=page.getByTestId("lab-camera-controls").first();
        await panel.locator('[data-camera-key="+"]:enabled').waitFor();
        const inspect=()=>panel.evaluate(node=>{
          const t=node.innerText;
          const distance=Number(t.match(/Distance\s+([0-9.e+-]+)/)?.[1]);
          const position=t.match(/Position\s+\(([^)]+)\)/)?.[1];
          const optics=t.match(/Near\s+(.+)$/m)?.[1];
          return {position,distance,optics};
        });
        row.start=await inspect();
        assert(row.start.distance>0 && row.start.optics.includes("Far"));
        await panel.press("+");
        row.zoom=await inspect();
        assert(Math.abs(row.zoom.distance/row.start.distance-0.8)<0.001);
        await panel.press("ArrowRight");
        row.orbit=await inspect();
        assert.notEqual(row.orbit.position,row.zoom.position);
        assert(Math.abs(row.orbit.distance/row.zoom.distance-1)<0.001);
        await panel.locator('[data-camera-key="Home"]').tap();
        row.reset=await inspect();
        assert(Math.abs(row.reset.distance/row.start.distance-1)<0.001);
      } else {
        const panel=page.getByTestId("lab-plane-controls");
        const read=()=>page.locator("canvas").first().evaluate(el=>{
          const host=el.closest("[inert]");
          return {inert:!!host,transform:host?.style.transform || ""};
        });
        row.start=await read();
        await panel.locator('[data-view-key="+"]').tap();
        row.zoom=await read();
        assert(row.zoom.inert && row.zoom.transform.includes("1.25"));
        await panel.press("ArrowRight");
        row.pan=await read();
        assert.notEqual(row.pan.transform,row.zoom.transform);
        await panel.press("Home");
        row.reset=await read();assert.deepEqual(row.reset,row.start);
        await panel.press("+");
        await page.setViewportSize({width:390,height:844});
        await page.waitForFunction(()=>!document.querySelector("canvas")?.closest("[inert]"));
        row.afterResize=await read();assert.deepEqual(row.afterResize,row.start);
        await panel.locator('[data-view-key="+"]').tap();
        await page.locator("[data-lab-close]").first().tap();
        assert((await read()).inert);
        await page.locator("[data-view-reset]").tap();
        row.afterFit=await read();assert.deepEqual(row.afterFit,row.start);
      }
      assert.deepEqual(row.errors,[]);
      row.pass=true;
    } catch(e) {
      row.error=e.message.slice(0,650);
      row.body=await page.locator("body").innerText({timeout:3000}).then(s=>s.slice(-600)).catch(()=>"");
      process.exitCode=1;
    } finally {
      console.log(id,row.pass,row.error || "");
      if(process.env.VIEW_REPORT)writeFileSync(process.env.VIEW_REPORT,JSON.stringify(report,null,2)+"\n");
      await page.close();
    }
  }
  assert(report.length);
} finally {await browser.close();}
