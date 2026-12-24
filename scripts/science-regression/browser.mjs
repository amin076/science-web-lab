// Run only against a local Vite preview of the built app. The modelContext
// shim records tools registered by the page. It is not a ChatGPT host test.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base = new URL(process.env.ESBIKO_TEST_BASE_URL || "http://127.0.0.1:4173");
assert(["127.0.0.1","localhost","[::1]"].includes(base.hostname));
const output = "artifacts/science-regression";
mkdirSync(output,{recursive:true});
const browser=await chromium.launch({headless:true,
  args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--enable-webgl"]});
try {
  const page=await browser.newPage({viewport:{width:1280,height:840},serviceWorkers:"block"});
  const errors=[];
  page.on("pageerror",e=>errors.push(String(e)));
  await page.route("**/*",route=>new URL(route.request().url()).origin===base.origin?route.continue():route.abort());
  await page.addInitScript(()=>{
    window.scienceTools = {};
    Object.defineProperty(document,"modelContext",{configurable:true,value:{
      registerTool: async (tool,{signal}={})=>{
        window.scienceTools[tool.name]=tool;
        signal?.addEventListener("abort",()=>{
          if(window.scienceTools[tool.name]===tool)delete window.scienceTools[tool.name];
        });
      }
    }});
  });
  async function open(id,params) {
    const url=new URL("/experiments/"+id+"/run?embed=mcp-app",base);
    for(const [k,v] of Object.entries(params))url.searchParams.set("mcp."+k,String(v));
    await page.goto(url.href,{waitUntil:"domcontentloaded"});
    await page.locator("canvas").first().waitFor({state:"visible"});
  }
  async function tool(name,input={},ok=true) {
    await page.waitForFunction(name=>!!window.scienceTools[name],name);
    const result=await page.evaluate(async ([name,params])=>
      JSON.parse(await window.scienceTools[name].execute(params)),[name,input]);
    assert.equal(result.ok,ok,JSON.stringify(result));
    return result.data;
  }
  for (const dim of [2,3]) {
    const cases=[[1,-1,6],[1,1,6],[1,-1,12],[-1,-1,12],[0,-1,6],[1,0,6],[1,1,0],[1,-1,1e-6]];
    for(const [i,[q1,q2,r]] of cases.entries()){
      const id="physics.electricity.coulomb-law-"+dim+"d";
      const config={q1,q2,x1:-r/2,x2:r/2,y1:0,y2:0};
      await open(id,config);
      const n=r<1e-4?null:8.99e-3*Math.abs(q1*q2)/(r*r);
      const direction=n===null?"undefined":!n?"neutral":q1*q2<0?"attractive":"repulsive";
      const label=n===null?"Undefined (separate charges)":n.toExponential(4)+" N";
      await page.waitForFunction(([label,direction,r])=>{
        const get=id=>document.querySelector('[data-testid="'+id+'"]');
        const csv=get("coulomb-snapshot")?.getAttribute("href");
        return get("coulomb-force")?.textContent===label &&
          get("coulomb-direction")?.textContent===direction.toUpperCase() && !!csv &&
          Number(decodeURIComponent(csv.split(",")[1]).split("\r\n")[1].split(",")[9])===r;
      },[label,direction,r]);
      const href=await page.getByTestId("coulomb-snapshot").getAttribute("href");
      const row=decodeURIComponent(href.split(",")[1]).split("\r\n")[1].split(",");
      assert.equal(row[11],direction);
      if(n===null)assert.equal(row[10],"");
      else assert(Math.abs(Number(row[10])-n)<=n*1e-10);
      if(dim===3){
        const state=await tool("esbiko_coulomb3d_get_state");
        assert.equal(state.force.direction,direction);
        assert.equal(state.units["force.newtons"],"N");
        assert.equal(state.force.newtons,n===null?null:Number(row[10]));
      }
      await page.screenshot({path:output+"/coulomb-"+dim+"d-"+i+".png",fullPage:true});
    }
  }
  await open("physics.mechanics.simple-pendulum",{lengthM:1,entryAngle:60,elasticity:1});
  const readPendulum=()=>tool("esbiko_pendulum_get_state");
  const a=-9.81*Math.sin(Math.PI/3);
  assert(Math.abs((await readPendulum()).angularAccelerationRadps2-a)<1e-9);
  await page.waitForFunction(text=>document.querySelector('[data-testid="pendulum-alpha"]')?.textContent===text,
    a.toFixed(2)+" rad/s²");
  await tool("esbiko_pendulum_configure",{lengthM:2});
  await page.waitForFunction(text=>document.querySelector('[data-testid="pendulum-alpha"]')?.textContent===text,
    (a/2).toFixed(2)+" rad/s²");
  assert(Math.abs((await readPendulum()).angularAccelerationRadps2-a/2)<1e-9);
  await open("physics.waves.surface-waves-double-slit",{slitGap:10,slitWidth:40});
  const readSlits=()=>tool("esbiko_ripple_get_state");
  const initial=await readSlits();
  assert(initial.adjusted && initial.widthCells===19 && initial.separationCells===20);
  await tool("esbiko_ripple_configure",{slitGap:100,slitWidth:20,frequency:4},false);
  assert.equal((await readSlits()).frequency,initial.frequency);
  await tool("esbiko_ripple_configure",{slitGap:100,slitWidth:17});
  const final=await readSlits();
  assert.equal(final.widthCells,35);
  assert.equal(final.separationCells,200);
  assert.deepEqual(errors,[]);
  console.log("PASS: local Coulomb, pendulum and double-slit browser probes. Review screenshots separately.");
} finally {await browser.close();}
