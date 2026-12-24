// Controlled reference exercises. Never substitute these values for live observations.
const pi = Math.PI;
const period = r => 2*pi*Math.sqrt(r**3/398600)/60;
const planet = x => Math.sqrt(x**3);
const lens = x => 10*x/(x-10);
const projectile = x => x===90 ? 0 : 20**2 * Math.sin(x*pi/90)/9.81;
const coulomb = x => 8.99e-3/(x*x)*1e6;
export const calculations = {
  'kepler-lab': planet, 'earth-orbit-lab': h => period(6371+h),
  'satellites-telescopes': r => period(r)/60,
  'solar-system': planet, 'solar-system-v2': e => 1-e,
  'ambient-pattern-studio': n => 360/n,
  'plate-tectonics': rate => rate * 10, 'evolution-of-life': age => age-66,
  'fractals-2d': n => 100*(.75**n),
  'regular-polygons-circle': n => n*Math.sin(2*pi/n)/2,
  doppler: v => 440*343/(343-v),
  'sound-waves': f => Math.abs(f-440), 'spatial-audio': r => 1/r,
  'moon-lander': t => 1.62*t, circuits: r => 9000/(r+1),
  'coulomb-law-2d': coulomb, 'coulomb-law-3d': coulomb,
  'archimedes-principle': rho => Math.min(100,rho/10),
  'circular-motion': w => 2*w*w, collision: restitution => 3*restitution,
  'compound-pendulum': l => 2*pi*Math.sqrt(2*l/(3*9.81)),
  'gearbox-differential-3d': left => 200-left,
  'gravity-comparison': x => Math.sqrt(2*x/9.81), gyroscope: w => .2*9.81*.4/(.5*.25**2*w),
  'html-reference-projectile': projectile, projectile,
  'pulley-system': f => (100-f)/10, seesaw: r => 98.1*r,
  'simple-pendulum': l => 2*pi*Math.sqrt(l/9.81),
  'simple-projectile': projectile, 'spring-mass': k => 2*pi/Math.sqrt(k),
  'two-body-gravity': planet, 'lens-mirror-2d': lens, 'lens-mirror-3d': lens,
  microscope: m => 180000/m, 'microscope-telescope': f => 200/f,
  gas: t => 100*t/300,
  'coupled-pendulums-cord': l => 2*pi*Math.sqrt(l/9.81),
  'multi-source-interference': n => Math.abs(n%1)===0.5 ? 0 : 2*Math.abs(Math.cos(pi*n)),
  'string-wave-lab': v => 6/v, 'surface-waves-double-slit': n => n*2,
};
export function evaluate(profile, value) {
  const {lo, hi, step} = profile.exercise;
  if (!Number.isFinite(value) || value<lo || value>hi || (step===1 && !Number.isInteger(value)))
    throw new RangeError('Outside the exercise domain');
  const f=calculations[profile.id.split('.').at(-1)];
  if (typeof f!=='function') throw new Error('No exercise for this version');
  const answer=f(value);
  if (!Number.isFinite(answer)) throw new RangeError('Undefined reference value');
  return answer;
}
export function samplesFor(profile) {
  const {lo,hi,step}=profile.exercise;
  const increments=Math.round((hi-lo)/step),n=Math.min(48,increments);
  return Array.from({length:n+1},(_,i)=>{
    const x=i===n ? hi : Number((lo+Math.round(increments*i/n)*step).toPrecision(12));
    return { x, y:evaluate(profile,x) };
  });
}
