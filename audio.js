(function () {
  'use strict';
  // Original, locally synthesized tabletop sounds. No downloads or audio loops.
  const settingsKey = 'island-audio-v1';
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  let context = null, master = null, resuming = null;
  let muted = false, volume = 0.45;
  const voices = new Set(), maxVoices = 16;
  const lastPlayed = new Map();
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) || 'null');
    if (saved && typeof saved.muted === 'boolean') muted = saved.muted;
    if (saved && Number.isFinite(saved.volume)) volume = Math.max(0, Math.min(1, saved.volume));
  } catch { /* Sound is optional; private browsing never blocks the game. */ }

  function persist() {
    try { localStorage.setItem(settingsKey, JSON.stringify({ muted, volume })); } catch { /* Keep session settings. */ }
  }
  function stopVoice(voice) {
    voices.delete(voice);
    try { voice.source.onended = null; voice.source.stop(); } catch { /* Already stopped. */ }
    voice.nodes.forEach(node => { try { node.disconnect(); } catch { /* Already disconnected. */ } });
  }
  function stopAll() { [...voices].forEach(stopVoice); }
  function updateGain() {
    if (!context || !master) return;
    try {
      master.gain.cancelScheduledValues(context.currentTime);
      master.gain.setValueAtTime(muted ? 0 : volume, context.currentTime);
    } catch { /* An interrupted audio device must not interrupt gameplay. */ }
  }

  async function unlock(event) {
    // Only a real gesture may construct or resume the context. Browsers also
    // enforce their own autoplay policy; programmatic clicks are not enough.
    const gesture = event?.isTrusted === true || window.navigator?.userActivation?.isActive === true;
    if (!gesture || muted || document.hidden || !AudioContext) return false;
    try {
      if (!context || context.state === 'closed') {
        context = new AudioContext();
        master = context.createGain();
        master.connect(context.destination);
        updateGain();
      }
      if (context.state !== 'running') {
        if (!resuming) resuming = Promise.resolve(context.resume()).finally(() => { resuming = null; });
        await resuming;
      }
      // Visibility can change while a browser is resuming the audio device.
      if (document.hidden || muted) { stopAll(); try { await context.suspend(); } catch {} return false; }
      return context.state === 'running';
    } catch { resuming = null; return false; }
  }

  function attach(source, nodes, when, duration) {
    while (voices.size >= maxVoices) stopVoice(voices.values().next().value);
    const voice = { source, nodes };
    voices.add(voice);
    source.onended = () => { voices.delete(voice); nodes.forEach(node => { try { node.disconnect(); } catch {} }); };
    try { source.start(when); source.stop(when + duration + 0.025); }
    catch { stopVoice(voice); }
  }
  function tone(frequency, duration, delay = 0, strength = 0.13, type = 'sine', endFrequency = frequency) {
    const at = context.currentTime + delay;
    const oscillator = context.createOscillator(), gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), at + duration);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(strength, at + Math.min(0.008, duration / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(gain); gain.connect(master);
    attach(oscillator, [oscillator, gain], at, duration);
  }
  function paper(delay = 0, strength = 0.16, duration = 0.07, frequency = 1900) {
    const at = context.currentTime + delay;
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
    source.buffer = buffer; filter.type = 'bandpass'; filter.frequency.value = frequency; filter.Q.value = 0.7;
    gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(strength, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter); filter.connect(gain); gain.connect(master);
    attach(source, [source, filter, gain], at, duration);
  }
  function wood(delay = 0, strength = 0.22) {
    tone(280, 0.075, delay, strength, 'sine', 105);
    paper(delay, 0.055, 0.025, 850);
  }
  const effects = {
    select() { paper(); tone(760, 0.05, 0, 0.035); },
    card() { paper(); paper(0.045, 0.11, 0.055, 2700); },
    resource() { wood(); tone(1120, 0.1, 0.015, 0.055); },
    place() { wood(); },
    supply() { wood(); tone(170, 0.24, 0.03, 0.065, 'triangle', 190); },
    repair() { wood(); wood(0.11, 0.13); tone(940, 0.09, 0.13, 0.055); },
    verify() { wood(0, 0.1); tone(640, 0.13, 0.02); tone(960, 0.18, 0.13); },
    cooperate() { wood(0, 0.1); [330, 440, 550].forEach((n, i) => tone(n, 0.3, 0.04 + i * 0.04, 0.065)); },
    offer() { paper(); tone(440, 0.11, 0.02, 0.09); tone(550, 0.14, 0.12, 0.09); },
    accept() { wood(); tone(740, 0.15, 0.05, 0.1); tone(990, 0.24, 0.17, 0.1); },
    turn() { wood(0, 0.12); tone(490, 0.12, 0.03, 0.09); tone(650, 0.17, 0.16, 0.09); },
    event() { paper(0, 0.2, 0.12); tone(165, 0.4, 0.03, 0.12); tone(220, 0.3, 0.18, 0.08); },
    victory() { [392, 494, 587, 784].forEach((n, i) => tone(n, 0.3, i * 0.12, 0.1)); },
    finish() { [440, 392, 330].forEach((n, i) => tone(n, 0.25, i * 0.13, 0.08)); },
    error() { tone(220, 0.12, 0, 0.09, 'triangle', 150); },
    decline() { paper(0, 0.09, 0.06); }
  };
  effects.trade = effects.accept;
  effects.close = effects.decline;
  function play(name) {
    try {
      if (!context || context.state !== 'running' || document.hidden || muted || volume === 0 || !effects[name]) return false;
      const now = context.currentTime;
      if (lastPlayed.has(name) && now - lastPlayed.get(name) < 0.035) return false;
      lastPlayed.set(name, now);
      effects[name]();
      return true;
    } catch { stopAll(); return false; }
  }
  function setMuted(value) {
    muted = !!value; if (muted) stopAll(); updateGain(); persist();
    return getSettings();
  }
  function setVolume(value) {
    const n = Number(value);
    if (Number.isFinite(n)) volume = Math.max(0, Math.min(1, n));
    if (volume === 0) stopAll(); updateGain(); persist(); return getSettings();
  }
  function getSettings() { return { muted, volume, supported: !!AudioContext, ready: context?.state === 'running' }; }
  document.addEventListener('pointerdown', event => { void unlock(event); }, { passive: true, capture: true });
  document.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') void unlock(event); }, { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopAll(); lastPlayed.clear();
      try { if (context && context.state !== 'closed') Promise.resolve(context.suspend()).catch(() => {}); } catch {}
    }
    // Resuming waits for the next real gesture, never auto-plays missed sounds.
  });
  window.ISLAND_AUDIO = Object.freeze({ unlock, play, setMuted, setVolume, getSettings });
})();
