import { createRadioTrack } from './radio-track.js';

// The two switches share a context. Each has its own bus and independent intent.
export function createSound(reportMusic, progress) {
  let ctx,
    master,
    wind,
    fan,
    insects,
    music,
    sleepTimer,
    view,
    enabled = false,
    last = 0,
    nextCall = 0,
    token = 0;
  function context() {
    if (!ctx) ctx = new AudioContext();
    clearTimeout(sleepTimer);
    return ctx;
  }
  function sleepIfIdle() {
    clearTimeout(sleepTimer);
    sleepTimer = setTimeout(() => {
      if (!enabled && !music?.active && ctx.state === 'running') ctx.suspend().catch(() => {});
    }, 420);
  }
  function balance() {
    if (master)
      master.gain.setTargetAtTime(enabled ? (music?.active ? 0.44 : 0.58) : 0, ctx.currentTime, 0.1);
  }
  function toggleMusic(night) {
    context();
    if (!music)
      music = createRadioTrack(
        ctx,
        (status) => {
          balance();
          if (!music.active) sleepIfIdle();
          reportMusic(status);
        },
        progress,
      );
    music.mix(view, night);
    music.toggle();
  }
  function spatialize(camera, night) {
    view = camera;
    if (music?.active) music.mix(view, night);
  }
  const gain = (to, value) => {
    const n = ctx.createGain();
    n.gain.value = value;
    n.connect(to);
    return n;
  };
  function wave(hz, destination, type = 'sine') {
    const n = ctx.createOscillator();
    n.type = type;
    n.frequency.value = hz;
    n.connect(destination);
    n.start();
    return n;
  }
  function open() {
    master = gain(ctx.destination, 0);
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
    const a = buffer.getChannelData(0);
    for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.loop = true;
    noise.buffer = buffer;
    wind = ctx.createBiquadFilter();
    wind.type = 'lowpass';
    wind.frequency.value = 410;
    noise.connect(wind).connect(gain(master, 0.15));
    noise.start();
    fan = gain(master, 0);
    wave(72, fan);
    wave(146, gain(fan, 0.18));
    insects = gain(master, 0);
    wave(3980, insects);
    wave(3996, gain(insects, 0.44));
  }
  function tone(hz, finish, level, decay, delay = 0, type = 'sine') {
    if (!enabled || ctx.state !== 'running') return;
    const voice = ctx.createOscillator(),
      amp = gain(master, 0),
      start = ctx.currentTime + delay;
    voice.type = type;
    voice.frequency.setValueAtTime(hz, start);
    voice.frequency.exponentialRampToValueAtTime(finish, start + decay * 0.57);
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(level, start + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.00001, start + decay);
    voice.connect(amp);
    voice.start(start);
    voice.stop(start + decay + 0.05);
    voice.onended = () => {
      voice.disconnect();
      amp.disconnect();
    };
  }
  function strike(kind) {
    if (kind === 'bell') {
      [1318.51, 1760, 2093].forEach((f, i) => {
        tone(f, f * 0.999, 0.048, 2.13, i * 0.136);
        tone(f * 2.64, f * 2.64, 0.009, 0.51, i * 0.136);
      });
    } else if (kind === 'cat') {
      tone(374, 574, 0.039, 0.28, 0, 'triangle');
      tone(525, 337, 0.031, 0.48, 0.154, 'triangle');
    } else if (kind === 'radio') {
      [385, 595, 520, 713].forEach((f, i) => tone(f, f * 1.01, 0.018, 0.095, 0.048 * i));
    } else if (kind === 'tv') tone(135, 61, 0.05, 0.21);
    else tone(824, 247, 0.028, 0.071, 0, 'triangle');
  }
  async function toggle() {
    const id = ++token;
    context();
    if (!master) open();
    const on = !enabled;
    if (on) await ctx.resume();
    if (id !== token) return enabled;
    enabled = on;
    balance();
    if (!on) sleepIfIdle();
    else strike('bell');
    return on;
  }
  function update(s) {
    if (!enabled || ctx.currentTime - last < 0.08) return;
    const t = (last = ctx.currentTime);
    wind.frequency.setTargetAtTime(468 + 150 * s.gust - 90 * s.night, t, 0.25);
    fan.gain.setTargetAtTime(0.0033 * s.speed, t, 0.11);
    const calls = Math.pow(0.5 + 0.5 * Math.sin(t * 2.64), 3) * (0.5 + 0.5 * Math.sin(t * 25));
    insects.gain.setTargetAtTime(0.006 * s.night * calls, t, 0.021);
    if (t > nextCall) {
      nextCall = t + 9 + Math.random() * 15;
      if (s.night < 0.42) {
        tone(2217, 2900, 0.012, 0.24);
        tone(2844, 1715, 0.011, 0.37, 0.16);
      } else if (s.gust > 0.55) tone(1318, 1316, 0.012, 1.75);
    }
  }
  function visibility() {
    if (!ctx || ctx.state === 'closed') return;
    music?.visibility(document.hidden);
    if (document.hidden) ctx.suspend().catch(() => {});
    else if (enabled) ctx.resume().catch(() => {});
  }
  document.addEventListener('visibilitychange', visibility);
  addEventListener('pagehide', (e) => {
    if (!ctx || e.persisted) return;
    clearTimeout(sleepTimer);
    music?.dispose();
    ctx.close();
  });
  return { toggle, update, strike, toggleMusic, spatialize, level: () => music?.meterLevel() ?? 0 };
}
