(function () {
  'use strict';
  const KEY = 'island-room-v1';
  function saved() { try { const s = JSON.parse(sessionStorage.getItem(KEY)); return s && /^[A-Z0-9]{6,10}$/.test(s.code) && typeof s.token === 'string' ? s : null; } catch { return null; } }
  function remember(value) { try { if (value) sessionStorage.setItem(KEY, JSON.stringify({ code: value.code, token: value.token })); else sessionStorage.removeItem(KEY); } catch { /* Memory session still works. */ } }
  async function request(path, { method = 'GET', token, body } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch((window.ISLAND_API_ORIGIN || '') + '/api/rooms' + path, { method, cache: 'no-store', credentials: 'same-origin', signal: controller.signal, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      let result;
      try { result = await response.json(); } catch { throw new Error('連線服務暫時無法使用，請稍後重試。'); }
      if (!response.ok) { const error = new Error(typeof result.error === 'string' ? result.error : result.error?.message || '房間操作未完成。'); error.status = response.status; error.code = typeof result.error?.code === 'string' ? result.error.code : undefined; throw error; }
      return result;
    } catch (e) { if (e.name === 'AbortError') throw new Error('連線逾時，先同步最新棋盤再操作。'); throw e; }
    finally { clearTimeout(timer); }
  }
  window.ISLAND_NET = Object.freeze({ saved, remember, request });
})();
