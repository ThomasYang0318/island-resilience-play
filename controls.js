(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const audio = window.ISLAND_AUDIO;
  const toggle = $('sound-toggle'), panel = $('sound-panel'), full = $('fullscreen-toggle');
  panel.setAttribute('aria-label', '聲音設定');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.innerHTML = '<div class="sound-heading"><strong>聲音</strong><button id="sound-close" type="button" aria-label="關閉聲音設定">✕</button></div><div class="sound-channels"><section class="sound-channel" aria-labelledby="music-title"><h3 id="music-title">背景音樂</h3><button id="music-mute" type="button" aria-pressed="false">關閉音樂</button><label for="music-volume">音量 <output id="music-value">25%</output></label><input id="music-volume" type="range" min="0" max="100" step="5" value="25"></section><section class="sound-channel" aria-labelledby="effects-title"><h3 id="effects-title">遊戲音效</h3><button id="sound-mute" type="button" aria-pressed="false">關閉音效</button><label for="sound-volume">音量 <output id="sound-value">45%</output></label><input id="sound-volume" type="range" min="0" max="100" step="5" value="45"></section></div><div class="sound-foot"><button id="sound-preview" type="button">試聽骰子</button><p id="sound-status" role="status">首次操作後播放，可分別關閉。</p></div>';
  const mute = $('sound-mute'), volume = $('sound-volume');
  const musicMute = $('music-mute'), musicVolume = $('music-volume');
  function refresh() {
    const s = audio?.getSettings() || { muted: true, volume: 0, musicMuted: true, musicVolume: 0, supported: false };
    const silent = (s.muted || s.volume === 0) && (s.musicMuted || s.musicVolume === 0);
    toggle.textContent = silent ? '聲音：關' : '聲音：開';
    mute.textContent = s.muted ? '開啟音效' : '關閉音效'; mute.setAttribute('aria-pressed', String(!s.muted));
    musicMute.textContent = s.musicMuted ? '開啟音樂' : '關閉音樂'; musicMute.setAttribute('aria-pressed', String(!s.musicMuted));
    volume.value = Math.round(s.volume * 100); $('sound-value').value = volume.value + '%';
    musicVolume.value = Math.round(s.musicVolume * 100); $('music-value').value = musicVolume.value + '%';
    if (!s.supported) $('sound-status').textContent = '這個瀏覽器不支援聲音，仍可正常遊玩。';
  }
  let soundOpener = toggle;
  function close() { panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); const target = (soundOpener?.id && $(soundOpener.id)) || toggle; target.focus({ preventScroll: true }); }
  function openSound(opener = toggle) { soundOpener = opener; panel.hidden = false; toggle.setAttribute('aria-expanded', 'true'); refresh(); panel.scrollTop = 0; $('sound-close').focus({ preventScroll: true }); }
  toggle.addEventListener('click', () => { if (panel.hidden) openSound(toggle); else close(); });
  $('sound-close').addEventListener('click', close);
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Tab') { const controls = Array.from(panel.querySelectorAll('button, input')); const first = controls[0], last = controls[controls.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
  });
  mute.addEventListener('click', async event => { audio?.setMuted(!audio.getSettings().muted); await audio?.unlock(event); refresh(); audio?.play('select'); });
  musicMute.addEventListener('click', async event => { audio?.setMusicMuted(!audio.getSettings().musicMuted); await audio?.unlock(event); refresh(); });
  volume.addEventListener('input', event => { audio?.setVolume(Number(volume.value) / 100); void audio?.unlock(event); refresh(); });
  musicVolume.addEventListener('input', event => { audio?.setMusicVolume(Number(musicVolume.value) / 100); void audio?.unlock(event); refresh(); });
  volume.addEventListener('change', () => audio?.play('resource'));
  $('sound-preview').addEventListener('click', async event => {
    await audio?.unlock(event);
    if (audio?.getSettings().muted || audio?.getSettings().volume === 0) $('sound-status').textContent = '請開啟音效並提高音量，再試聽。';
    else { audio?.play('dice'); $('sound-status').textContent = '若仍無聲，請檢查裝置音量與靜音模式。'; }
  });
  function updateMusicScene() { audio?.setScene(document.body.classList.contains('board-mode') ? 'game' : 'menu'); }
  new MutationObserver(updateMusicScene).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  updateMusicScene();
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        if (!document.documentElement.requestFullscreen) throw new Error('unsupported');
        await document.documentElement.requestFullscreen();
        if (window.matchMedia('(pointer: coarse)').matches && screen.orientation?.lock) {
          try { await screen.orientation.lock('landscape'); } catch { /* Manual rotation remains available. */ }
        }
      }
    } catch {
      const t = $('toast'); t.textContent = '此瀏覽器無法切換全螢幕，可將手機橫放繼續遊玩。'; t.hidden = false;
      setTimeout(() => { t.hidden = true; }, 4000);
    }
  }
  full.addEventListener('click', toggleFullscreen);
  window.ISLAND_CONTROLS = Object.freeze({ openSound, toggleFullscreen });
  document.addEventListener('fullscreenchange', () => { full.textContent = document.fullscreenElement ? '退出全螢幕' : '全螢幕'; });
  $('orientation-close').addEventListener('click', () => { $('orientation-note').hidden = true; try { sessionStorage.setItem('island-rotate-dismissed', '1'); } catch {} });
  try { if (sessionStorage.getItem('island-rotate-dismissed')) $('orientation-note').hidden = true; } catch {}
  // Block input only on the formal phone board; do not reset or reload the game.
  const portraitPhone = window.matchMedia('(max-width: 900px) and (orientation: portrait) and (pointer: coarse)');
  const guard = document.createElement('section');
  guard.className = 'landscape-guard'; guard.hidden = true; guard.tabIndex = -1;
  guard.setAttribute('role', 'dialog'); guard.setAttribute('aria-modal', 'true');
  guard.setAttribute('aria-labelledby', 'landscape-title');
  guard.innerHTML = '<span class="rotate-phone" aria-hidden="true">↻</span><h2 id="landscape-title">請將手機橫放</h2><p>橫向遊玩，獲得最佳體驗。</p><p class="rotate-help">若畫面沒有轉向，請關閉手機的直向鎖定。<br>轉回橫向即可繼續，遊戲進度會保留。</p>';
  document.body.append(guard);
  let blocked = false, previousFocus = null;
  const inertBefore = new Map();
  function updateOrientation() {
    const needed = portraitPhone.matches && document.body.classList.contains('board-mode') && !document.body.classList.contains('tutorial-mode');
    if (needed === blocked) return;
    blocked = needed; guard.hidden = !needed;
    if (needed) {
      previousFocus = document.activeElement;
      for (const child of document.body.children) if (child !== guard && !['SCRIPT','STYLE'].includes(child.tagName)) { inertBefore.set(child, child.inert); child.inert = true; }
      guard.focus({preventScroll:true});
    } else {
      inertBefore.forEach((value,child) => { child.inert = value; }); inertBefore.clear();
      if (previousFocus?.isConnected) previousFocus.focus({preventScroll:true});
      else $('main').focus({preventScroll:true});
    }
  }
  portraitPhone.addEventListener('change', updateOrientation);
  new MutationObserver(updateOrientation).observe(document.body, {attributes:true,attributeFilter:['class']});
  updateOrientation();
  refresh();
})();
