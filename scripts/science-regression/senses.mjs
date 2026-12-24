// Run from the repository root: node scripts/science-regression/senses.mjs [trusted-source-root]
// The original implementation is supported for regression comparison only.
// Graph spies detect connections; they do not measure any device's speakers.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';

const root = resolve(process.argv[2] || '.', 'src/simulations/subjects/physics');
const file = name => resolve(root, name);
const read = name => readFileSync(file(name), 'utf8');
const load = name => import(pathToFileURL(file(name)).href);
let passed = 0, failed = 0;
async function check(name, test) {
  try { await test(); passed++; console.log('PASS',name); }
  catch (error) {
    failed++;
    console.error('FAIL ' + name + ': ' + error.message);
  }
}
function close(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + ' vs ' + expected);
}

function fakeContext() {
  const nodes = [];
  function node(kind, extra = {}) {
    const n = {
      kind, children: new Set(),
      connect(other) { this.children.add(other); return other; },
      disconnect() { this.children.clear(); },
      ...extra,
    };
    nodes.push(n);
    return n;
  }
  const param = () => ({
    setValueAtTime(v) { this.value = v; },
    setTargetAtTime(v) { this.value = v; },
  });
  return {
    nodes, currentTime: 2, state: 'running', closed: 0, destination: node('output'),
    async close() { this.closed++; this.state = 'closed'; },
    createAnalyser() {
      const analyser = node('analyser', {
        getByteTimeDomainData(a) {
          const connected = nodes.some(n => n.kind === 'mic' && n.children.has(analyser));
          a.fill(connected ? 192 : 128); // fake constant input vs silence
        },
      });
      Object.defineProperty(analyser, 'frequencyBinCount', { get: () => analyser.fftSize / 2 });
      return analyser;
    },
    createGain() { return node('gain', { gain: param() }); },
    createMediaStreamSource() { return node('mic'); },
    createOscillator() {
      return node('oscillator', {
        frequency: param(), start(t) { this.at = t; this.live = true; }, stop() { this.live = false; },
      });
    },
  };
}
function reaches(n, target) {
  return n === target || [...n.children].some(child => reaches(child, target));
}
function fakeStream() {
  const tracks = [0, 1].map(() => Object.assign(new EventTarget(), {
    stops: 0, readyState: 'live', stop() { this.stops++; this.readyState = 'ended'; },
  }));
  return { getTracks: () => tracks };
}
const sound = 'acoustics/SoundWaves/';
const { createSoundPlayer } = existsSync(file(sound + 'soundPlayer.js'))
  ? await load(sound + 'soundPlayer.js') : {};
const tone = { mode: 'generator', freq1: 440, freq2: 444, waveType: 'sine', volume: 1 };
const mic = { ...tone, mode: 'mic' };
function playerFixture() {
  const contexts = [], statuses = [], requests = [];
  const dependencies = {
    createContext: () => { const c = fakeContext(); contexts.push(c); return c; },
    getMicrophone: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
  };
  const player = createSoundPlayer(dependencies);
  return { player, contexts, statuses, requests, start: settings => player.start(settings, state => statuses.push(state)) };
}

// Run the original snippets only when explicitly pointed to the older tree.
if (!createSoundPlayer) {
  for (const late of [false, true]) await check('original microphone ' + (late ? 'late grant' : 'routing'), async () => {
    const s = read(sound + 'SoundWavesLab.jsx');
    const ctx = fakeContext(), stream = fakeStream();
    let grant;
    const refs = Object.fromEntries('audioCtxRef osc1Ref osc2Ref micStreamRef gainNodeRef analyserRef dataArrayRef'
      .split(' ').map(name => [name, { current: null }]));
    const api = runInNewContext(s.slice(s.indexOf('const stopAudio ='), s.indexOf('const toggleSimulation =')) +
      ';({startSimulation, stopAudio})', { ...refs, ...mic, window: { AudioContext: class { constructor() { return ctx; } } },
        setIsPlaying() {}, navigator: { mediaDevices: { getUserMedia: () => new Promise(r => { grant = r; }) } } });
    const waiting = api.startSimulation();
    if (late) api.stopAudio();
    grant(stream);
    await waiting;
    if (late) assert.ok(stream.getTracks().every(t => t.stops === 1), 'late tracks remain live');
    else assert.ok(!reaches(ctx.nodes.find(n => n.kind === 'mic'), ctx.destination), 'mic reaches speakers');
  });
} else {
  await check('tone to mic, analysis only, independent graphs, track termination', async () => {
    const { player, contexts, statuses, requests, start } = playerFixture();
    await start(tone);
    const osc = contexts[0].nodes.find(n => n.kind === 'oscillator');
    assert.ok(osc.live && reaches(osc, contexts[0].destination));
    const waiting = start(mic), stream = fakeStream();
    assert.equal(contexts[0].closed, 1);
    assert.equal(osc.live, false);
    assert.equal(player.readSamples(), null);
    requests[0].resolve(stream);
    await waiting;
    const c = contexts[1], source = c.nodes.find(n => n.kind === 'mic');
    assert.ok(reaches(source, c.nodes.find(n => n.kind === 'analyser')));
    assert.equal(reaches(source, c.destination), false);
    assert.equal(player.readSamples()[0], 192);
    assert.equal(player.readSamples().length, 2048);
    assert.equal(statuses.at(-1), 'playing');
    stream.getTracks()[0].dispatchEvent(new Event('ended'));
    assert.equal(statuses.at(-1), 'idle');
    assert.equal(player.readSamples(), null);
    assert.ok(stream.getTracks().every(t => t.stops === 1));
    assert.ok(c.nodes.every(n => n.children.size === 0));
    assert.equal(c.closed, 1);
  });
  for (const action of ['stop', 'dispose', 'replace']) await check('late mic after ' + action, async () => {
    const { player, contexts, statuses, requests, start } = playerFixture();
    const waiting = start(mic), stream = fakeStream();
    if (action === 'replace') await start(tone);
    else player[action]();
    const snapshot = [...statuses];
    requests[0].resolve(stream);
    await waiting;
    assert.deepEqual(statuses, snapshot);
    assert.ok(stream.getTracks().every(t => t.stops === 1));
    assert.ok(!contexts[0].nodes.some(n => n.kind === 'mic'));
    assert.equal(contexts[0].closed, 1);
    if (action === 'replace') assert.equal(statuses.at(-1), 'playing');
    player.dispose();
  });
  await check('denial, stale rejection, replacement stream, idempotent stop', async () => {
    const { player, contexts, statuses, requests, start } = playerFixture();
    let waiting = start(mic);
    requests[0].reject(new Error('denied'));
    await waiting;
    assert.equal(statuses.at(-1), 'error');
    const stale = start(mic);
    waiting = start(mic);
    const stream = fakeStream();
    requests[2].resolve(stream);
    await waiting;
    requests[1].reject(new Error('old denial'));
    await stale;
    assert.equal(statuses.at(-1), 'playing');
    player.stop(); player.stop(); player.dispose();
    assert.ok(contexts.every(c => c.closed === 1));
    assert.ok(stream.getTracks().every(t => t.stops === 1));
  });
  await check('stop during resume', async () => {
    const ctx = fakeContext();
    let resumeDone;
    ctx.state = 'suspended';
    ctx.resume = () => new Promise(r => { resumeDone = r; });
    let requests = 0;
    const player = createSoundPlayer({ createContext: () => ctx, getMicrophone: () => { requests++; } });
    const waiting = player.start(mic, () => {});
    player.stop();
    resumeDone();
    await waiting;
    assert.equal(requests, 0);
    assert.equal(ctx.closed, 1);
  });
  await check('input graph fails after permission', async () => {
    const { player, contexts, statuses, requests, start } = playerFixture();
    const opening = start(mic);
    const stream = fakeStream();
    contexts[0].createMediaStreamSource = () => { throw Error('source unavailable'); };
    requests[0].resolve(stream);
    await opening;
    assert.equal(statuses.at(-1), 'error');
    assert.equal(contexts[0].closed, 1);
    assert.equal(player.readSamples(), null);
    assert.ok(stream.getTracks().every(t => t.stops === 1));
  });
  await check('beat frequency, normalized amplitude, synchronous phase and live edits', async () => {
    const { player, contexts, start } = playerFixture();
    await start({ ...tone, mode: 'beats' });
    const c = contexts[0], [a, b] = c.nodes.filter(n => n.kind === 'oscillator');
    const gain = c.nodes.find(n => n.kind === 'gain').gain;
    assert.equal(a.at, b.at);
    assert.equal(b.frequency.value - a.frequency.value, 4);
    close(gain.value, 0.5);
    const angle = 2 * Math.PI / 44100;
    for (let i = 0; i < 44100; i++) {
      const value = gain.value * (Math.sin(a.frequency.value * angle * i) + Math.sin(b.frequency.value * angle * i));
      assert.ok(Math.abs(value) <= 1);
    }
    player.update({ ...tone, mode: 'beats', freq2: 449, volume: 0.2 });
    close(gain.value, 0.1);
    assert.equal(b.frequency.value, 449);
    player.stop();
    assert.ok(!a.live && !b.live && c.closed === 1);
  });
}

const optics = 'optics/';
const specimens = optics + 'microscope/specimenModel.js';
const shared = existsSync(file(specimens)) ? await load(specimens) : null;
const standalone = optics + 'microscope/MicroscopeSpecimens.jsx';
const companion = optics + 'microscope-telescope/SpecimenExplorer.jsx';
for (const path of [standalone, companion]) {
  await check('field and scale bar ' + path, () => {
    const s = read(path);
    if (shared) {
      if (path === companion) assert.match(s, /<MicroscopeSpecimens /);
      else assert.match(s, /renderSpecimen\(element.getContext/);
      if (path === companion) {
        assert.match(s, /from '\.\.\/microscope\/MicroscopeSpecimens'/);
        assert.match(s, /<MicroscopeSpecimens specimen=\{specimen\} magnification=\{magnification\}/);
        return; // The companion delegates to the tested renderer.
      }
    }
    const { renderSpecimen, microscopeFieldWidthUm } = shared ?? runInNewContext(
      s.slice(s.indexOf('const clamp ='), s.indexOf('export default function')).replace('export function', 'function') +
      ';({ renderSpecimen, microscopeFieldWidthUm })', { window: { devicePixelRatio: 1 } });
    for (const [width, height] of [[360,234],[800,520],[239,155],[422,625]]) {
      for (const mag of [100,400,1000,40,153.7]) for (const dpr of [1,2]) {
        const arcs = [], labels = [], moves = [], lines = [], cells = [];
        const ctx = new Proxy({
          canvas: {}, arc: (x,y,r) => arcs.push(r), fillText: s => labels.push(s),
          moveTo: (x,y) => moves.push([x,y]), lineTo: (x,y) => lines.push([x,y]),
          roundRect: (x,y,w,h,r) => { assert.ok(Math.min(w,h,r) > 0); cells.push([x,y]); },
        }, { get: (target, key) => target[key] ?? (() => {}) });
        renderSpecimen(ctx,width,height,'leaf',mag,0.5,1,dpr);
        const diameter = 2 * arcs[0], barPx = lines[0][0] - moves[0][0];
        const diameterUm = diameter / barPx * parseFloat(labels.at(-1));
        close(microscopeFieldWidthUm(mag), 180000 / mag);
        close(diameterUm, 180000 / mag);
        close(diameter, Math.min(width,height) * 0.94);
        assert.equal(ctx.canvas.width, width * dpr);
        const columns = [...new Set(cells.map(([x]) => x))].sort((x,y) => x-y);
        close((columns[1]-columns[0]) / barPx * parseFloat(labels.at(-1)), 75);
      }
    }
  });
}

// An optional raster check independently measures the aperture and white tick
// centres. The required trace tests above run without any native dependency.
const require = createRequire(import.meta.url);
let nativeCanvas;
try { nativeCanvas = require('@napi-rs/canvas'); }
catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
  console.log('SKIP optional native raster check: @napi-rs/canvas unavailable');
}
if (shared && nativeCanvas) await check('12 offscreen raster measurements', () => {
  for (const width of [360,800]) for (const dpr of [1,2]) for (const mag of [100,400,1000]) {
    const height = width * 0.65;
    const canvas = nativeCanvas.createCanvas(width * dpr, height * dpr);
    const ctx = canvas.getContext('2d');
    shared.renderSpecimen(ctx,width,height,'leaf',mag,0.5,1,dpr);
    function positions(y, match) {
      const pixels = ctx.getImageData(0, y*dpr, canvas.width, 1).data;
      const xs = [];
      for (let j = 0; j < pixels.length; j += 4) {
        if (match(pixels[j],pixels[j+1],pixels[j+2])) xs.push(j / 4);
      }
      return xs;
    }
    const rim = positions(height / 2, (_,g) => g >= 43); // leaf vs dark background
    const ticks = positions(height - 32, (r,g,b) => Math.min(r,g,b) > 185);
    const gap = ticks.findIndex((x,i) => i > 0 && x > ticks[i-1]+1);
    assert.ok(gap > 0);
    const diameter = rim.at(-1) - rim[0] + 1;
    const bar = (ticks[gap] + ticks.at(-1) - ticks[0] - ticks[gap-1]) / 2;
    close(diameter, 0.94 * height * dpr, 1);
    close(bar, diameter / 10, 1);
  }
});

const { focusInstrument, focusCurve, sampleInstrument, configureInstrument, defaultInstrumentParameters: defaults } =
  await load(optics + 'microscope-telescope/instrumentModel.js');
await check('near-focus regression at object distance 8.04 mm', () => {
  const p = configureInstrument(defaults, { objectDistance: 8.04 });
  const points = focusCurve(p);
  close(sampleInstrument(p).idealSeparation * 1000, 1628);
  assert.equal(new Set(points.map(x => x.separation)).size, 41);
  assert.equal(sampleInstrument(p).focusTargetMm, null);
  assert.throws(() => focusInstrument(p), RangeError);
  assert.equal(points.at(-1).separation, 1600);
});
await check('all instrument modes, including exact focus and travel limits', () => {
  const tests = [5,8,8.0001,8.05,9,100,8*1580/(1580-8)].map(objectDistance => ({ objectDistance }));
  tests.push({ mode:'refractor' }, { mode:'reflector' }, { mode:'reflector', objectiveFocal:5, eyepieceFocal:5 });
  for (const patch of tests) {
    const p = configureInstrument(defaults, patch), s = sampleInstrument(p);
    const points = focusCurve(p);
    assert.equal(points.length, 41);
    for (let i = 0; i < points.length; i++) {
      const { separation, spread } = points[i];
      assert.ok(separation >= 10 && separation <= 1600);
      assert.ok(!i || separation > points[i-1].separation);
      assert.ok(Number.isFinite(spread) && spread >= 0);
      if (s.idealSeparation !== null) {
        const q = p.mode === 'microscope' ? 1 / (1 / p.objectiveFocal - 1 / p.objectDistance) : p.objectiveFocal;
        const expect = 2000 * p.apertureRadius * Math.abs(separation - q - p.eyepieceFocal) / (q * p.eyepieceFocal);
        close(spread, expect);
      }
    }
    const target = s.idealSeparation === null ? null : 1000 * s.idealSeparation;
    if (target === null || target < 10 - 1e-9 || target > 1600 + 1e-9) {
      assert.throws(() => focusInstrument(p), RangeError);
      if ('focusTargetMm' in s) assert.equal(s.focusTargetMm, null);
    } else {
      const focused = sampleInstrument(focusInstrument(p));
      assert.equal(focused.focused, true);
      assert.ok(points.some(v => Math.abs(v.separation - target) < 1e-8 && Math.abs(v.spread) < 1e-8),
        'the exact reachable focus must be sampled');
    }
  }
});
console.log('Senses: ' + passed + ' groups passed, ' + failed + ' failed (synthetic audio graph, canvas trace, optical calculations).');
if (failed) process.exitCode = 1;
