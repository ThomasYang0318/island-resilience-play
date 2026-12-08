(function () {
  'use strict';
  // All sounds and both music arrangements are original, synthesized locally.
  const settingsKey = 'island-audio-v1';
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  let context = null, master = null, musicBus = null, resuming = null;
  let muted = false, volume = 0.45, musicMuted = false, musicVolume = 0.25;
  let scene = 'menu', musicTimer = null, musicStep = 0, nextBeat = 0;
  const voices = new Set(), musicVoices = new Set(), maxVoices = 16;
  const lastPlayed = new Map();
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) || 'null');
    if (saved && typeof saved.muted === 'boolean') muted = saved.muted;
    if (saved && Number.isFinite(saved.volume)) volume = Math.max(0, Math.min(1, saved.volume));
    if (saved && typeof saved.musicMuted === 'boolean') musicMuted = saved.musicMuted;
    else if (saved?.muted === true) musicMuted = true; // Respect a previous silent preference.
    if (saved && Number.isFinite(saved.musicVolume)) musicVolume = Math.max(0, Math.min(1, saved.musicVolume));
  } catch { /* Sound is optional; private browsing never blocks the game. */ }

  function persist() {
    try { localStorage.setItem(settingsKey, JSON.stringify({ muted, volume, musicMuted, musicVolume })); } catch { /* Keep session settings. */ }
  }
  function stopVoice(voice) {
    voice.group.delete(voice);
    try { voice.source.onended = null; voice.source.stop(); } catch { /* Already stopped. */ }
    voice.nodes.forEach(node => { try { node.disconnect(); } catch { /* Already disconnected. */ } });
  }
  function stopEffects() { [...voices].forEach(stopVoice); }
  function stopMusic() {
    if (musicTimer !== null) clearTimeout(musicTimer);
    musicTimer = null;
    [...musicVoices].forEach(stopVoice);
  }
  function stopAll() { stopEffects(); stopMusic(); }
  function updateGain() {
    if (!context || !master) return;
    try {
      for (const [bus, level] of [[master, muted ? 0 : volume], [musicBus, musicMuted ? 0 : musicVolume]]) {
        bus.gain.cancelScheduledValues(context.currentTime);
        bus.gain.setValueAtTime(level, context.currentTime);
      }
    } catch { /* An interrupted audio device must not interrupt gameplay. */ }
  }

  async function unlock(event) {
    // A real gesture is required even if this API is called programmatically.
    const gesture = event?.isTrusted === true || window.navigator?.userActivation?.isActive === true;
    if (!gesture || (muted && musicMuted) || document.hidden || !AudioContext) return false;
    try {
      if (!context || context.state === 'closed') {
        stopAll();
        context = new AudioContext();
        master = context.createGain(); musicBus = context.createGain();
        master.connect(context.destination); musicBus.connect(context.destination);
        updateGain();
      }
      if (context.state !== 'running') {
        if (!resuming) resuming = Promise.resolve(context.resume()).finally(() => { resuming = null; });
        await resuming;
      }
      if (document.hidden || (muted && musicMuted)) { stopAll(); try { await context.suspend(); } catch {} return false; }
      syncMusic();
      return context.state === 'running';
    } catch { resuming = null; stopMusic(); return false; }
  }

  function attach(source, nodes, when, duration, group = voices) {
    const limit = group === voices ? maxVoices : 8;
    while (group.size >= limit) stopVoice(group.values().next().value);
    const voice = { source, nodes, group };
    group.add(voice);
    source.onended = () => { group.delete(voice); nodes.forEach(node => { try { node.disconnect(); } catch {} }); };
    try { source.start(when); source.stop(when + duration + 0.025); }
    catch { stopVoice(voice); }
  }
  function tone(frequency, duration, delay = 0, strength = 0.13, type = 'sine', endFrequency = frequency, music = false) {
    const at = context.currentTime + delay;
    const oscillator = context.createOscillator(), gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), at + duration);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(strength, at + Math.min(music ? 0.025 : 0.008, duration / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(gain); gain.connect(music ? musicBus : master);
    attach(oscillator, [oscillator, gain], at, duration, music ? musicVoices : voices);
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
  // Short, sparse pentatonic phrases with rests; two 32-step arrangements.
  // A single look-ahead scheduler bounds both timers and active audio nodes.
  const themes = {
    menu: { beat: 0.55, notes: [72,0,76,0,79,0,76,0,74,0,69,0,72,0,0,0,67,0,72,0,76,0,79,0,74,0,72,0,69,0,0,0], bass: [48,45,41,43] },
    game: { beat: 0.42, notes: [60,0,67,72,0,64,0,67,62,0,69,0,67,0,0,0,64,0,72,76,0,67,0,64,62,0,67,0,60,0,0,0], bass: [36,41,45,43] }
  };
  const frequency = midi => 440 * Math.pow(2, (midi - 69) / 12);
  function scheduleMusic() {
    musicTimer = null;
    if (!context || context.state !== 'running' || document.hidden || musicMuted || musicVolume === 0) { stopMusic(); return; }
    try {
      const theme = themes[scene];
      if (nextBeat < context.currentTime - 0.25) nextBeat = context.currentTime + 0.04;
      while (nextBeat < context.currentTime + 0.15) {
        const delay = Math.max(0, nextBeat - context.currentTime), step = musicStep % 32;
        if (theme.notes[step]) tone(frequency(theme.notes[step]), 0.65, delay, 0.14, 'sine', frequency(theme.notes[step]), true);
        if (step % 8 === 0) tone(frequency(theme.bass[step / 8]), 1.25, delay, 0.12, 'triangle', frequency(theme.bass[step / 8]), true);
        musicStep++; nextBeat += theme.beat;
      }
      musicTimer = setTimeout(scheduleMusic, 100);
    } catch { stopMusic(); }
  }
  function syncMusic() {
    if (!context || context.state !== 'running' || document.hidden || musicMuted || musicVolume === 0) { stopMusic(); return; }
    if (musicTimer !== null) return;
    nextBeat = context.currentTime + 0.04; musicStep = 0; scheduleMusic();
  }
  function setScene(value) {
    if (!themes[value] || scene === value) return getSettings();
    scene = value; stopMusic(); syncMusic(); return getSettings();
  }
  const effects = {
    select() { paper(); tone(760, 0.05, 0, 0.035); },
    card() { paper(); paper(0.045, 0.11, 0.055, 2700); },
    resource() { wood(); tone(1120, 0.1, 0.015, 0.055); },
    place() { wood(); },
    supply() { wood(); tone(170, 0.24, 0.03, 0.065, 'triangle', 190); },
    repair() { wood(); wood(0.11, 0.13); tone(940, 0.09, 0.13, 0.055); },
    verify() { wood(0, 0.1); tone(640, 0.13, 0.02); tone(960, 0.18, 0.13); },
    build() { wood(0, 0.12); wood(0.12, 0.09); tone(440, 0.18, 0.2, 0.06); },
    cooperate() { wood(0, 0.1); [330, 440, 550].forEach((n, i) => tone(n, 0.3, 0.04 + i * 0.04, 0.065)); },
    offer() { paper(); tone(440, 0.11, 0.02, 0.09); tone(550, 0.14, 0.12, 0.09); },
    accept() { wood(); tone(740, 0.15, 0.05, 0.1); tone(990, 0.24, 0.17, 0.1); },
    turn() { wood(0, 0.12); tone(490, 0.12, 0.03, 0.09); tone(650, 0.17, 0.16, 0.09); },
    diceImpact() { wood(0, 0.27); paper(0.005, 0.07, 0.035, 1250); },
    diceBounce() { wood(0, 0.17); },
    diceSettle() { wood(0, 0.09); paper(0.015, 0.035, 0.035, 1400); },
    dice() { [0,0.07,0.15,0.26,0.4].forEach((delay, i) => wood(delay, 0.18 - i * 0.02)); },
    event() { paper(0, 0.2, 0.12); tone(165, 0.4, 0.03, 0.12); tone(220, 0.3, 0.18, 0.08); },
    victory() { [392, 494, 587, 784].forEach((n, i) => tone(n, 0.3, i * 0.12, 0.1)); },
    finish() { [440, 392, 330].forEach((n, i) => tone(n, 0.25, i * 0.13, 0.08)); },
    error() { tone(220, 0.12, 0, 0.09, 'triangle', 150); },
    decline() { paper(0, 0.09, 0.06); }
  };
  effects.trade = effects.accept; effects.close = effects.decline;
  function play(name) {
    try {
      if (!context || context.state !== 'running' || document.hidden || muted || volume === 0 || !effects[name]) return false;
      const now = context.currentTime;
      if (lastPlayed.has(name) && now - lastPlayed.get(name) < 0.035) return false;
      lastPlayed.set(name, now); effects[name](); return true;
    } catch { stopEffects(); return false; }
  }
  function setMuted(value) {
    muted = !!value; if (muted) stopEffects(); updateGain(); persist(); return getSettings();
  }
  function setVolume(value) {
    const n = Number(value);
    if (Number.isFinite(n)) volume = Math.max(0, Math.min(1, n));
    if (volume === 0) stopEffects(); updateGain(); persist(); return getSettings();
  }
  function setMusicMuted(value) {
    musicMuted = !!value; updateGain(); syncMusic(); persist(); return getSettings();
  }
  function setMusicVolume(value) {
    const n = Number(value);
    if (Number.isFinite(n)) musicVolume = Math.max(0, Math.min(1, n));
    updateGain(); syncMusic(); persist(); return getSettings();
  }
  function getSettings() {
    return { muted, volume, musicMuted, musicVolume, scene, supported: !!AudioContext, ready: context?.state === 'running', musicPlaying: musicTimer !== null };
  }
  document.addEventListener('pointerdown', event => { void unlock(event); }, { passive: true, capture: true });
  document.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') void unlock(event); }, { capture: true });
  function pause() {
    stopAll(); lastPlayed.clear();
    try { if (context && context.state !== 'closed') Promise.resolve(context.suspend()).catch(() => {}); } catch {}
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    // The next real gesture resumes; missed music and effects are never replayed.
  });
  window.addEventListener?.('pagehide', pause);
  window.ISLAND_AUDIO = Object.freeze({ unlock, play, setMuted, setVolume, setMusicMuted, setMusicVolume, setScene, getSettings });
})();
