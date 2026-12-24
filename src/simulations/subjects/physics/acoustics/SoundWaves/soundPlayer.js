// Each run owns its graph. In particular a microphone must never inherit an
// analyser that was connected to the speakers by a previous generator run.
export function createSoundPlayer({
  createContext = () => new (window.AudioContext || window.webkitAudioContext)(),
  getMicrophone = () => navigator.mediaDevices.getUserMedia({ audio: true }),
} = {}) {
  let active = null;

  function release() {
    const run = active;
    if (!run) return;
    active = null; // Invalidate pending resume/permission continuations first.
    for (const track of run.stream?.getTracks() ?? []) {
      track.removeEventListener("ended", run.onEnded);
      track.stop();
    }
    run.source?.disconnect();
    for (const osc of run.oscillators) {
      osc.stop();
      osc.disconnect();
    }
    run.gain?.disconnect();
    run.analyser?.disconnect();
    if (run.ctx && run.ctx.state !== "closed") {
      run.ctx.close().catch(() => {}); // All inputs and outputs are already detached.
    }
  }

  function stop() {
    const run = active;
    release();
    run?.notify("idle");
  }

  function update(settings) {
    const run = active;
    if (!run || settings.mode !== run.mode || run.mode === "mic") return;
    run.settings = settings;
    if (!run.gain) return;
    const now = run.ctx.currentTime;
    run.oscillators.forEach((osc, index) => {
      osc.frequency.setTargetAtTime(index ? settings.freq2 : settings.freq1, now, 0.1);
      osc.type = settings.waveType;
    });
    run.gain.gain.setTargetAtTime(settings.volume / run.oscillators.length, now, 0.1);
  }

  // Invoke only from a user gesture. A permission prompt cannot be cancelled
  // programmatically, so stop late tracks without ever adding them to a graph.
  async function start(settings, notify) {
    stop();
    const run = { mode: settings.mode, settings, notify, oscillators: [] };
    active = run;
    notify("starting");
    try {
      const ctx = createContext();
      run.ctx = ctx;
      if (ctx.state === "suspended") await ctx.resume();
      if (active !== run) return;
      const analyser = ctx.createAnalyser();
      run.analyser = analyser;
      analyser.fftSize = 2048;
      run.samples = new Uint8Array(analyser.fftSize);
      if (run.mode === "mic") {
        const stream = await getMicrophone();
        if (active !== run) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        run.stream = stream;
        run.onEnded = () => { if (active === run) stop(); };
        const tracks = stream.getTracks();
        if (!tracks.length || tracks.some(track => track.readyState === "ended")) {
          throw new Error("Microphone disconnected");
        }
        tracks.forEach(track => track.addEventListener("ended", run.onEnded));
        run.source = ctx.createMediaStreamSource(stream);
        run.source.connect(analyser); // Analysis only. No output connection.
      } else {
        const { freq1, freq2, waveType, volume } = run.settings;
        const frequencies = run.mode === "beats" ? [freq1, freq2] : [freq1];
        const gain = ctx.createGain();
        run.gain = gain;
        gain.gain.setValueAtTime(volume / frequencies.length, ctx.currentTime);
        gain.connect(analyser);
        analyser.connect(ctx.destination);
        const oscillators = frequencies.map(frequency => {
          const osc = ctx.createOscillator();
          osc.type = waveType;
          osc.frequency.setValueAtTime(frequency, ctx.currentTime);
          osc.connect(gain);
          return osc;
        });
        // Schedule both sources at the same audio-clock instant.
        const startTime = ctx.currentTime + 0.01;
        for (const osc of oscillators) {
          osc.start(startTime);
          run.oscillators.push(osc);
        }
      }
      notify("playing");
    } catch {
      if (active !== run) return;
      release();
      notify("error");
    }
  }

  function readSamples() {
    const run = active;
    if (!run?.analyser || (!run.source && !run.gain)) return null;
    run.analyser.getByteTimeDomainData(run.samples);
    return run.samples;
  }

  return { start, stop, update, readSamples, dispose: release };
}
