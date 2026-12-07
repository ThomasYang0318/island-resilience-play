(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const audio = window.ISLAND_AUDIO;
  const toggle = $('sound-toggle'), panel = $('sound-panel'), mute = $('sound-mute');
  const volume = $('sound-volume'), full = $('fullscreen-toggle');
  function refresh() {
    const s = audio?.getSettings() || { muted: true, volume: 0, supported: false };
    toggle.textContent = s.muted || s.volume === 0 ? '音效：關' : '音效';
    mute.textContent = s.muted ? '開啟音效' : '靜音'; mute.setAttribute('aria-pressed', String(s.muted));
    volume.value = Math.round(s.volume * 100); $('sound-value').value = volume.value + '%';
    if (!s.supported) $('sound-status').textContent = '這個瀏覽器不支援音效，仍可正常遊玩。';
  }
  let soundOpener = toggle;
  function close() { panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); const target = (soundOpener?.id && $(soundOpener.id)) || toggle; target.focus({ preventScroll: true }); }
  function openSound(opener = toggle) { soundOpener = opener; panel.hidden = false; toggle.setAttribute('aria-expanded', 'true'); refresh(); mute.focus(); }
  toggle.addEventListener('click', () => { if (panel.hidden) openSound(toggle); else close(); });
  $('sound-close').addEventListener('click', close);
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Tab') { const controls = Array.from(panel.querySelectorAll('button, input')); const first = controls[0], last = controls[controls.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
  });
  mute.addEventListener('click', async event => { audio?.setMuted(!audio.getSettings().muted); await audio?.unlock(event); refresh(); audio?.play('select'); });
  volume.addEventListener('input', () => { audio?.setVolume(Number(volume.value) / 100); refresh(); });
  volume.addEventListener('change', () => audio?.play('resource'));
  $('sound-preview').addEventListener('click', async event => {
    await audio?.unlock(event);
    if (audio?.getSettings().muted || audio?.getSettings().volume === 0) $('sound-status').textContent = '請開啟音效並提高音量，再試聽。';
    else { audio?.play('trade'); $('sound-status').textContent = '若仍無聲，請檢查裝置音量與靜音模式。'; }
  });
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
