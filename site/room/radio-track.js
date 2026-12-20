// The radio is one stereo source. Keep the stereo image and add two quiet early
// reflections, with no feedback loop or impulse file to fetch.
export const trackTitle = 'Love and Work';
export const artist = 'Theodore Shapiro';

export function createRadioTrack(ctx, notify, progress) {
  const audio = new Audio();
  audio.preload = 'none';
  audio.loop = true;
  const source = ctx.createMediaElementSource(audio);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = -3;
  const pan = ctx.createStereoPanner();
  const volume = ctx.createGain();
  const fade = ctx.createGain();
  fade.gain.value = 0;
  const meter = ctx.createAnalyser();
  meter.fftSize = 512;
  const samples = new Float32Array(meter.fftSize);
  source.connect(meter).connect(filter).connect(volume).connect(pan).connect(fade);
  fade.connect(ctx.destination);
  for (const [seconds, side, level] of [
    [0.023, -0.45, 0.058],
    [0.041, 0.36, 0.039],
  ]) {
    const wall = ctx.createDelay(0.1);
    const sidePan = ctx.createStereoPanner();
    const reflection = ctx.createGain();
    wall.delayTime.value = seconds;
    sidePan.pan.value = side;
    reflection.gain.value = level;
    volume.connect(wall).connect(sidePan).connect(reflection).connect(fade);
  }

  let desired = false,
    serial = 0,
    pauseTimer,
    status = 'idle';
  let lastMix = -1,
    lastRead = -1,
    level = 0;
  function setStatus(next) {
    if (status === next) return;
    status = next;
    notify(next);
  }
  function mix(view, night) {
    const t = ctx.currentTime;
    if (t - lastMix < 0.032 && lastMix >= 0) return;
    lastMix = t;
    const near = view ? Math.max(0, Math.min(1, (6.6 - view.distance) / 5.8)) : 0.25;
    const smooth = (param, value) => param.setTargetAtTime(value, t, 0.16);
    smooth(pan.pan, (view?.side ?? 0) * 0.44);
    smooth(volume.gain, (0.44 + 0.2 * near) * (1 - 0.09 * night));
    smooth(filter.frequency, Math.min(ctx.sampleRate * 0.46, 10500 + 7400 * near - 1300 * night));
  }
  function meterLevel() {
    if (status !== 'playing') return 0;
    if (ctx.currentTime - lastRead < 1 / 30) return level;
    lastRead = ctx.currentTime;
    meter.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const x of samples) sum += x * x;
    level = Math.min(1, 3.1 * Math.sqrt(sum / samples.length));
    return level;
  }
  function ramp(value, time) {
    fade.gain.cancelScheduledValues(ctx.currentTime);
    fade.gain.setTargetAtTime(value, ctx.currentTime, time);
  }
  function fail() {
    if (!desired) return;
    ++serial;
    desired = false;
    audio.pause();
    ramp(0, 0.03);
    setStatus('error');
  }
  function play() {
    const request = ++serial;
    clearTimeout(pauseTimer);
    desired = true;
    setStatus('loading');
    // Both calls belong to the original click for browsers requiring a user gesture.
    if (!audio.src || audio.error) audio.src = new URL('./assets/love-and-work.mp3', import.meta.url).href;
    Promise.all([ctx.resume(), audio.play()])
      .then(() => {
        // A reversal during fade-out resumes an already running element.
        if (request === serial && status === 'loading' && !audio.paused && audio.readyState >= 3)
          audio.onplaying();
      })
      .catch(() => {
        if (request === serial) fail();
      });
  }
  function pause() {
    ++serial;
    desired = false;
    ramp(0, 0.042);
    if (status === 'loading' || document.hidden) audio.pause();
    else pauseTimer = setTimeout(() => audio.pause(), 220);
    setStatus('paused');
  }
  audio.onplaying = () => {
    if (!desired || document.hidden) return;
    ramp(1, 0.18);
    setStatus('playing');
  };
  audio.onwaiting = () => {
    if (desired && !document.hidden) setStatus('loading');
  };
  audio.onerror = fail;
  audio.ontimeupdate = () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) progress(audio.currentTime / audio.duration);
  };
  // Stop the media clock when the document is hidden, preserving user intent.
  function visibility(hidden) {
    if (hidden) {
      ++serial;
      audio.pause();
      ramp(0, 0.02);
    } else if (desired) play();
  }
  return {
    get active() {
      return desired;
    },
    toggle() {
      if (desired) pause();
      else play();
    },
    mix,
    meterLevel,
    visibility,
    dispose() {
      desired = false;
      ++serial;
      clearTimeout(pauseTimer);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    },
  };
}
