import {eccentricAnomaly,solarScale} from "@/esbiko-physics/astronomy/solarSessionModel.js";

const dayMs=86400000;
const origin=Date.UTC(2000,0,1);
const asDate=days=>new Date(origin+days*dayMs).toISOString().slice(0,10);

export default function OrbitReadout({focus,days,epochDays,onEpoch}) {
  const scale=solarScale("realistic");
  const id=scale[focus]?.year?focus:"earth";
  const planet=scale[id];
  const a=planet.orbitMajor/scale.earth.orbitMajor;
  const r=a*(1-planet.focusOffset/planet.orbitMajor*Math.cos(eccentricAnomaly(planet,days)));
  const speed=29.7847*Math.sqrt(2/r-1/a);
  return <details className="absolute left-3 top-[100px] z-20 max-w-[calc(100%-24px)] rounded-xl border border-sky-200/20 bg-[#071324]/90 text-sky-50 shadow-xl backdrop-blur-md">
    <summary className="cursor-pointer px-3 py-2.5 text-xs font-semibold tracking-wide">
      Solar System V2 <span className="ml-2 text-cyan-300 capitalize">{id} · {r.toFixed(3)} AU</span>
    </summary>
    <div className="max-h-[45dvh] overflow-auto px-3 pb-3 text-xs">
      <div className="flex justify-between border-t border-white/15 py-3 font-mono">
        <span>{speed.toFixed(2)} km/s</span><span>{planet.year} d orbit</span>
      </div>
      <div>Model date · {asDate(days)}</div>
      <label className="mt-2 block">Start date
        <input type="date" value={asDate(epochDays)} min={asDate(-36525)} max={asDate(36525)}
          className="ml-2 rounded border border-sky-600 bg-slate-900 p-2 [color-scheme:dark]"
          onChange={event=>{
            const value=(event.target.valueAsNumber-origin)/dayMs;
            if(Math.abs(value)<=36525)onEpoch(value);
          }}/>
      </label>
      <p className="mt-2 max-w-56 text-slate-300">Ideal Kepler orbits with a common perihelion on 1 Jan 2000. Dates show model time only.</p>
    </div>
  </details>;
}
