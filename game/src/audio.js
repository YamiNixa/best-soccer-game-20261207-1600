// All sound is synthesized with WebAudio — no audio files, no network.
// A kick is a short filtered thump, the whistle is two sharp tones, and a
// goal gets a burst of filtered noise standing in for the crowd.

export function createSound() {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  // Resume on the first gesture: browsers keep the context suspended until one.
  function unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }

  function tone(freq, dur, type, gain, when = 0) {
    const c = ensure();
    if (!c || muted) return;
    const t0 = c.currentTime + when;
    const osc = c.createOscillator();
    const amp = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, gain, lowpass) {
    const c = ensure();
    if (!c || muted) return;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const amp = c.createGain();
    amp.gain.value = gain;
    src.connect(filter).connect(amp).connect(c.destination);
    src.start();
  }

  return {
    unlock,
    setMuted(v) { muted = !!v; },
    isMuted() { return muted; },
    kick(power = 1) { tone(140, 0.09, 'sine', 0.35 * power); noise(0.05, 0.12, 900); },
    pass() { tone(220, 0.06, 'triangle', 0.18); },
    bounce() { tone(90, 0.05, 'sine', 0.12); },
    click() { tone(660, 0.04, 'square', 0.06); },
    whistle(long = false) {
      tone(2350, long ? 0.5 : 0.18, 'square', 0.09);
      tone(2350, long ? 0.5 : 0.18, 'square', 0.09, long ? 0.55 : 0.22);
      if (long) tone(2350, 0.7, 'square', 0.09, 1.1);
    },
    cheer() {
      noise(1.4, 0.5, 1400);
      tone(523, 0.35, 'triangle', 0.08, 0.05);
      tone(659, 0.35, 'triangle', 0.08, 0.12);
      tone(784, 0.5, 'triangle', 0.1, 0.2);
      tone(1047, 0.6, 'triangle', 0.08, 0.3); // the cheer lifts at the end
    },
    groan() { noise(0.8, 0.22, 500); },
  };
}
