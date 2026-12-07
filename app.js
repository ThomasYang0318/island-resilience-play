(function () {
  'use strict';
  const E = window.ISLAND_ENGINE, C = window.ISLAND_CONTENT, B = window.ISLAND_BOT, N = window.ISLAND_NET;
  const main = document.getElementById('main');
  const sound = name => window.ISLAND_AUDIO?.play(name);
  // Compare confirmed state, not renders: polling and rejected requests stay silent.
  function soundTransition(before, after) {
    if (!before || !after || view === 'tutorial') return;
    if (before.phase !== after.phase && after.phase === 'finished') { sound(E.outcome(after).reached ? 'victory' : 'finish'); return; }
    if (after.competitive && !before.rolled && after.rolled) { sound('dice'); return; }
    if (before.round !== after.round) { sound('event'); return; }
    if ((after.placements?.length || 0) > (before.placements?.length || 0)) { sound(after.placements[after.placements.length - 1].project); return; }
    if ((after.tradeCount || 0) > (before.tradeCount || 0)) { sound('trade'); return; }
    if (after.pending && after.pending.id !== before.pending?.id) { sound('offer'); return; }
    if (E.currentActor(before) !== E.currentActor(after)) sound('turn');
  }
  let game = null, view = 'home', actor = 'civil', scenario = 'competition', draft = null;
  let quizType = 'pre', quizValues = [], preAnswers = null, postAnswers = null, reflection = '';
  let toastTimer, focusBeforeModal, focusBeforeModalId, botTimer, pollTimer;
  let setupRole = 'civil', setupExpanded = false;
  let mode = 'local', selfRole = 'civil', room = null, credential = N.saved(), connected = false, busy = false, syncing = false;
  let tradeResult = null;
  let chosenMode = null, counterOfferId = null, localNotes = ['', '', ''], lastBotText = '', lobbyError = '';
  let sessionEpoch = 0;
  let selectedProject = null, selectedZone = null, tradeOpen = false, mobileMenuOpen = false;
  const tutorialKey = 'island-tutorial-v3';
  let onboardingOpen = false, tutorialMemory = false;
  let tutorialNode = null, tutorialReturn = 'home';
  function tutorialSeen() { if (tutorialMemory) return true; try { return ['completed', 'skipped'].includes(localStorage.getItem(tutorialKey)); } catch { return false; } }
  function rememberTutorial(value) { tutorialMemory = true; try { localStorage.setItem(tutorialKey, value); } catch { /* Private browsing can still play. */ } }
  function startOnboarding() {
    if (busy) { notify('請等目前操作完成'); return; }
    clearTimeout(botTimer); tradeOpen = false; closeModal(); onboardingOpen = true;
    const finish = completed => { rememberTutorial(completed ? 'completed' : 'skipped'); onboardingOpen = false; closeModal(); scheduleBot(); };
    const node = window.ISLAND_ONBOARDING.mount({h,onExit:finish,liveRoom:!!room,returnLabel:game?'繼續遊玩':'返回首頁'});
    openModal('新手教學', node, null, null, () => { rememberTutorial('skipped'); onboardingOpen = false; scheduleBot(); });
  }
  function startTutorial() {
    if (window.ISLAND_ONBOARDING) return startOnboarding();
    if (busy) { notify('請等目前操作完成，再開始練習。'); return; }
    if (view === 'tutorial') return;
    tutorialReturn = view === 'welcome' ? 'home' : view;
    clearTimeout(botTimer); closeModal(); tradeOpen = false;
    tutorialNode = window.ISLAND_TUTORIAL.mount({ h, piece, token, onExit: exitTutorial, liveRoom: !!room,
      returnLabel: game || room ? '繼續遊戲' : '開始遊戲' });
    view = 'tutorial'; render(true);
  }
  function exitTutorial(completed) {
    if (completed || !tutorialSeen()) rememberTutorial(completed ? 'completed' : 'skipped');
    tutorialNode = null;
    const next = ['game', 'lobby', 'result'].includes(tutorialReturn) ? (game || room ? (room?.status === 'lobby' ? 'lobby' : 'game') : 'home') : tutorialReturn;
    view = next; render(true); scheduleBot();
  }
  const projectProps = { supply: 'ship', repair: 'antenna', verify: 'search', cooperate: 'pact', build:'harbor' };
  const projectNames = { supply: '配送', repair: '維修', verify: '查證', cooperate: '合作', build:'建設' };
  const resourceProps = { m: 'crate', t: 'tools', b: 'coins' };
  const metricProps = ['home', 'signal', 'trust'];
  const roleNames = { civil: '海港國', engineer: '工業國', partner: '商業國' };
  const roleLabels = { civil: '物資', engineer: '技術', partner: '預算' };
  const zoneProps = { harbor: 'harbor', city: 'home', relay: 'antenna', north: 'support', south: 'antenna', route: 'transfer' };
  const zoneNames = { harbor: '港口', city: '城鎮', relay: '主站', north: '支援', south: '副站', route: '轉運' };
  const resourceColors = { m: 'materials', t: 'engineering', b: 'budget' };
  const symbols = { m: '▦', t: '◇', b: '◉' };
  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (key === 'class') node.className = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (key === 'value') node.value = value;
      else if (key === 'checked') node.checked = !!value;
      else if (key === 'disabled') node.disabled = !!value;
      else if (key === 'draggable') node.draggable = !!value;
      else if (value !== false && value != null) node.setAttribute(key, String(value));
    }
    children.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false).forEach(child => node.append(child instanceof Node ? child : document.createTextNode(String(child))));
    return node;
  }
  const p = (text, cls) => h('p', { class: cls || '' }, text);
  const btn = (label, fn, cls = 'primary', disabled = false) => h('button', { class: 'button ' + cls, type: 'button', onclick: fn, disabled }, label);
  const link = (label, url, cls) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', class: cls || '' }, label);
  const role = id => E.ROLES.find(r => r.id === id);
  const costLabel = cost => Object.entries(cost).map(([key, amount]) => amount + ' ' + E.RESOURCES[key]).join(' ＋ ');
  function notify(message) { clearTimeout(toastTimer); const t = document.getElementById('toast'); t.textContent = message; t.hidden = false; toastTimer = setTimeout(() => { t.hidden = true; }, 4500); }
  function run(fn, message) { try { game = fn(); if (!game.pending) { actor = E.currentActor(game) || actor; draft = newDraft(); } render(false); if (message) notify(message); } catch (e) { notify(e.message); } }
  function navigate(next) { if (next === 'tutorial') { startTutorial(); return; } if (view === 'tutorial') { tutorialNode = null; if (!tutorialSeen()) rememberTutorial('skipped'); } if (onboardingOpen) { onboardingOpen = false; closeModal(); } view = next === 'game' && room?.status === 'lobby' ? 'lobby' : next; render(true); if (view === 'game') scheduleBot(); }
  function render(focus) {
    if (!E || !C) { main.replaceChildren(p('內容載入未完成，請重新整理後再試。')); return; }
    if (view === 'tutorial' && main.firstChild === tutorialNode) return;
    const screens = { tutorial: () => tutorialNode, welcome: welcomeView, lobby: lobbyView, home: homeView, game: game ? (game.phase === 'finished' ? resultView : gameView) : homeView, guide: guideView, sources: sourcesView, quiz: quizView, result: resultView };
    main.replaceChildren((screens[view] || homeView)());
    document.body.classList.toggle('board-mode', view === 'tutorial' || (view === 'game' && game && game.phase === 'playing'));
    document.body.classList.toggle('tutorial-mode', view === 'tutorial');
    document.querySelectorAll('[data-view]').forEach(b => { const selected = b.dataset.view === view; b.classList.toggle('active', selected); if (selected) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (focus) { main.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: 'instant' }); }
    if (window.ISLAND_ONBOARDING && view === 'game' && game?.phase === 'playing' && !busy && !tutorialSeen() && !onboardingOpen) queueMicrotask(() => { if (view === 'game' && game?.phase === 'playing' && !busy && !tutorialSeen() && !onboardingOpen) startTutorial(); });
    if (tradeOpen && game && game.phase === 'playing') openModal('資源交換', tradePanel(), null, null, () => { tradeOpen = false; });
  }
  function shell(...children) { return h('div', { class: 'shell page' }, children); }
  function head(eyebrow, title, description, action) { return h('div', { class: 'screen-head' }, h('div', {}, p(eyebrow, 'eyebrow'), h('h1', {}, title), p(description)), action); }
  function newDraft(from = actor) {
    const others = E.ROLES.filter(r => r.id !== from), preferredGive = role(from).specialty, preferredWant = preferredGive === 'b' ? 'm' : 'b';
    const keys = Object.keys(E.RESOURCES || {m:0,t:0,b:0});
    const stock = id => game?.holdings?.[E.ROLES.findIndex(r => r.id === id)] || {m:1,t:1,b:1};
    for (const wantKey of [preferredWant, ...keys.filter(k => k !== preferredWant)]) {
      for (const other of others) {
        const giveKey = [preferredGive, ...keys.filter(k => k !== preferredGive)].find(k => k !== wantKey && stock(from)[k] > 0);
        if (giveKey && stock(other.id)[wantKey] > 0) return {from,to:other.id,giveKey,giveQty:1,wantKey,wantQty:1};
      }
    }
    return {from,to:others[0].id,giveKey:preferredGive,giveQty:1,wantKey:preferredWant,wantQty:1};
  }
  function draftReason(d = draft) {
    if (!d) return '請選擇交換內容。';
    if (d.giveKey === d.wantKey) return '請選擇不同種類的資源。';
    for (const [id,key,qty] of [[d.from,d.giveKey,d.giveQty],[d.to,d.wantKey,d.wantQty]]) {
      const stock = game.holdings[E.ROLES.findIndex(r => r.id === id)];
      if (!Number.isInteger(qty) || qty < 1 || qty > 4) return '每方數量需為 1–4。';
      if (!stock || !(stock[key] >= qty)) return roleNames[id] + '的' + E.RESOURCES[key] + '不足，請調整數量或資源。';
    }
    if (game.offerCount >= 150) return '本局提案已達上限，請完成回合。';
    return '';
  }
  function recordTradeResult(before, after) {
    const offer = before?.pending;
    if (!offer || !after || after.pending || before.round !== after.round) return false;
    if (mode !== 'local' && ![offer.from,offer.to].includes(selfRole)) return false;
    const entries = (after.log || []).slice(before.log?.length || 0);
    if (entries.some(e => e.kind === 'counter' || e.kind === 'offer')) return false;
    const reply = entries.find(e => e.kind === 'trade' || e.kind === 'decline');
    if (!reply) return false;
    tradeResult = {offer:{...offer},accepted:reply.kind === 'trade'};
    if (mode === 'local' || offer.from === selfRole) draft = {...offer};
    counterOfferId = null;
    return true;
  }
  function startGame() { sessionEpoch++; clearTimeout(botTimer); game = E.newGame(scenario); actor = mode === 'single' ? selfRole : 'civil'; draft = newDraft(); selectedProject = null; selectedZone = null; counterOfferId = null; localNotes = Array(E.totalRounds(game)).fill(''); lastBotText = ''; tradeResult = null; tradeOpen = false; postAnswers = null; reflection = ''; navigate('game'); sound('event'); if (!tutorialSeen()) startTutorial(); else scheduleBot(); }
  function scenarioSelect() {
    const s = h('select', { id: 'scenario-select', 'aria-label': '選擇難度', onchange: e => { scenario = e.target.value; } }, Object.entries(E.SCENARIOS).filter(([key]) => key.startsWith('competition')).map(([key]) => h('option', { value: key }, key === 'competition' ? '一般' : '挑戰')));
    s.value = scenario; return s;
  }
  function welcomeView() {
    return shell(h('section', { class:'tutorial-welcome' },
      h('div', {class:'mode-cover'}, h('div', {class:'mode-copy'}, h('h1', {}, '島嶼韌性'), p('交換資源，一起維持民生、通訊與信任。')), homeBoard()),
      h('h2', {}, '第一次玩？'), p('用 2 分鐘練習交換與放牌。'),
      h('div', {class:'tutorial-actions'}, btn('教學', startTutorial), btn('開始', () => { rememberTutorial('skipped'); navigate('home'); }, 'secondary'))));
  }
  function homeBoard() {
    return h('div', {class:'home-board', 'aria-hidden':true}, window.ISLAND_BOARD?.create(h) || h('img', {src:'./board-map.svg', class:'board-map', alt:'', draggable:false}),
      E.ZONES.map(z => h('span', {class:'home-model', 'data-zone':z.id}, piece(zoneProps[z.id]))));
  }
  function homeView() {
    return h('div', { class: 'shell page mode-screen' },
      h('div', {class:'mode-cover'}, h('div', {class:'mode-copy'}, h('h1', {}, '島嶼韌性')), homeBoard()),
      h('div', { class: 'mode-grid', 'aria-label':'遊戲模式' }, [['single', '單人'], ['online', '連線'], ['local', '同桌']].map(([id, name]) => h('button', { type: 'button', class: 'mode-card' + (chosenMode === id ? ' selected' : ''), 'data-mode': id, 'aria-pressed':chosenMode === id, disabled: busy, onclick: () => { if (id === 'single') { const go = () => { detachRoom(); mode = 'single'; chosenMode = 'single'; selfRole = 'civil'; preAnswers = null; startGame(); }; if (game || room) confirmReset(go); else go(); } else { chosenMode = id; lobbyError = ''; render(false); } } }, name))),
      chosenMode && h('section', { class: 'mode-options', 'aria-label':'開始遊戲' },
        h('details', {class:'game-setup-options', open:setupExpanded, ontoggle:e => { setupExpanded = e.currentTarget.open; }}, h('summary', {}, '設定'), chosenMode !== 'local' && [h('p', {}, '選角色'), rolePicker()], h('label', {for:'scenario-select'}, '難度'), scenarioSelect()),
        chosenMode === 'online' ? roomEntry() : h('div', { class: 'setup-actions' }, btn('開始', () => { const go = () => { detachRoom(); mode = chosenMode; selfRole = setupRole; preAnswers = null; startGame(); }; if (game || room) confirmReset(go); else go(); }, 'primary', busy)),
        chosenMode && p(chosenMode === 'single' ? '與兩位電腦玩家合作。' : chosenMode === 'local' ? '共用一台裝置，輪流操作。' : '最多三人，各用自己的裝置。', 'small')),
      lobbyError && p(lobbyError, 'room-error'),
      (game || room) && h('div', { class: 'setup-actions' }, btn('繼續目前進度', () => navigate(room?.status === 'lobby' ? 'lobby' : 'game'), 'secondary')),
      room && h('div', {class:'setup-actions'}, btn('離桌', leaveRoom, 'text', busy)),
      credential && !room && h('div', { class: 'setup-actions' }, btn('重連房間 ' + credential.code, restoreRoom, 'secondary', busy), btn('忘記房間', () => { N.remember(null); credential = null; render(false); }, 'text')),
      h('div', { class: 'setup-actions home-secondary' }, btn('教學',startTutorial,'text',busy), btn('規則', () => navigate('guide'), 'text'), btn('課前測驗', () => { const go = () => { detachRoom(); mode = 'local'; game = null; quizType = 'pre'; quizValues = []; navigate('quiz'); }; if (game || room) confirmReset(go); else go(); }, 'text', busy)));
  }
  function rolePicker() {
    return h('div', { class: 'role-picker', 'aria-label': '選擇角色' }, E.ROLES.map(r => h('button', { type: 'button', class: 'role-choice' + (setupRole === r.id ? ' selected' : ''), 'data-role': r.id, disabled: busy, 'aria-label':r.name + '，' + costLabel(r.resources), 'aria-pressed': setupRole === r.id, onclick: () => { setupRole = r.id; render(false); } }, roleLabels[r.id])));
  }
  function roomEntry() {
    const input = h('input', { class: 'room-input', id: 'room-code-input', 'aria-label': '房號', placeholder: '輸入房號', maxlength: 10, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, required: true });
    return h('div', { class: 'room-entry' }, h('div', { class: 'room-actions' }, btn('建立房間', () => enterRoom('create'), 'primary', busy)),
      h('form', { class: 'room-form', onsubmit: e => { e.preventDefault(); enterRoom('join', input.value.trim().toUpperCase()); } }, input, h('button', { type: 'submit', class: 'button secondary', disabled: busy }, '加入')),
      p('新房主選席；加入者自動入空席。', 'small'));
  }
  function detachRoom() { sessionEpoch++; clearTimeout(pollTimer); clearTimeout(botTimer); room = null; credential = null; connected = false; busy = false; syncing = false; closeModal(); N.remember(null); tradeResult = null; draft = null; }
  async function enterRoom(action, code) {
    if (busy) return;
    if (room) { notify('請先回到目前房間，再離桌。'); return; }
    if (action === 'join' && !/^[A-Z0-9]{8}$/.test(code)) { lobbyError = '請輸入完整的八碼房號。'; render(false); return; }
    const epoch = ++sessionEpoch;
    busy = true; syncing = false; lobbyError = ''; render(false);
    try {
      const result = await N.request(action === 'create' ? '' : '/' + code + '/join', { method: 'POST', body: action === 'create' ? { role: setupRole, scenario } : {} });
      if (epoch !== sessionEpoch) return;
      credential = { code: result.room.code, token: result.token }; N.remember(credential); mode = 'online'; localNotes = ['', '', '']; preAnswers = null; postAnswers = null; reflection = ''; applyRoom(result.room, true);
    } catch (e) { if (epoch === sessionEpoch) { lobbyError = e.message; render(false); } }
    finally { if (epoch === sessionEpoch) { busy = false; render(false); schedulePoll(); } }
  }
  async function restoreRoom() {
    if (!credential || busy) return;
    const epoch = ++sessionEpoch, cred = credential;
    busy = true; syncing = false; mode = 'online';
    try {
      const result = await N.request('/' + cred.code, { token: cred.token });
      if (epoch === sessionEpoch) applyRoom(result.room, true);
    } catch (e) {
      if (epoch !== sessionEpoch) return;
      lobbyError = e.message; connected = false;
      if ([401,403,404,410].includes(e.status)) clearInvalidRoom();
    } finally { if (epoch === sessionEpoch) { busy = false; render(false); schedulePoll(); } }
  }
  function clearInvalidRoom() {
    sessionEpoch++; busy = false; syncing = false;
    room = null; game = null; credential = null; mode = 'local'; connected = false;
    tradeOpen = false; counterOfferId = null; selectedProject = null; selectedZone = null;
    closeModal(); clearTimeout(pollTimer); N.remember(null); if (view !== 'tutorial') view = 'home'; render(false);
  }
  function applyRoom(next, navigateRoom = false) {
    if (room && next.code === room.code && next.revision < room.revision) return;
    const changed = !room || next.code !== room.code || next.revision !== room.revision;
    const wasLobby = !room || room.status === 'lobby';
    room = next; mode = 'online'; connected = true; selfRole = next.you;
    if (changed) {
      const previous = game, keepTrade = tradeOpen;
      if (room && !wasLobby) soundTransition(previous, next.game);
      game = next.game; actor = selfRole; selectedProject = null; selectedZone = null;
      const resolved = recordTradeResult(previous, game);
      if (!previous || previous.round !== game?.round || previous.phase !== game?.phase) { tradeResult = null; draft = newDraft(selfRole); counterOfferId = null; }
      else if (!draft || draft.from !== selfRole) draft = newDraft(selfRole);
      if (counterOfferId && counterOfferId !== game?.pending?.id) counterOfferId = null;
      tradeOpen = !!game && game.phase === 'playing' && keepTrade;
      if (!tradeOpen && !mobileMenuOpen) closeModal();
    }
    if (view !== 'tutorial' && (navigateRoom || (wasLobby && next.status !== 'lobby') || (view === 'lobby' && next.status !== 'lobby'))) view = next.status === 'lobby' ? 'lobby' : 'game';
    if (changed || navigateRoom) render(false);
  }
  function schedulePoll() { clearTimeout(pollTimer); if (mode === 'online' && credential && room) pollTimer = setTimeout(syncRoom, document.hidden ? 5000 : 1500); }
  async function syncRoom() {
    if (!credential || syncing || busy) { schedulePoll(); return; }
    syncing = true; const epoch = sessionEpoch, cred = credential;
    try {
      const result = await N.request('/' + cred.code, { token: cred.token });
      if (epoch !== sessionEpoch) return;
      const wasConnected = connected; applyRoom(result.room); if (!wasConnected) render(false);
      if (botActor() && room.status === 'playing') await command({ type: 'botStep' }, '', true);
    } catch (e) {
      if (epoch !== sessionEpoch) return;
      connected = false;
      if ([401,403,404,410].includes(e.status)) { lobbyError = e.message; clearInvalidRoom(); }
      render(false);
    } finally { if (epoch === sessionEpoch) { syncing = false; schedulePoll(); } }
  }
  function lobbyView() {
    if (!room) return homeView();
    const host = room.hostRole === selfRole, empty = room.seats.some(s => s.kind === 'empty');
    return h('div', { class: 'shell page lobby-screen' }, h('div', { class: 'lobby-head' }, h('h1', {}, '房間'), connectionBadge()),
      h('div', { class: 'room-plaque' }, h('strong', { class: 'room-code' }, room.code), btn('複製房號', async () => { try { await navigator.clipboard.writeText(room.code); notify('房號已複製'); } catch { notify('請選取房號複製'); } }, 'room-copy')),
      h('div', { class: 'lobby-seats' }, room.seats.map(s => h('article', { class: 'lobby-seat' + (s.role === selfRole ? ' self' : ''), 'data-role': s.role, 'data-state': s.kind === 'empty' ? 'empty' : s.kind === 'bot' ? 'ai' : 'occupied' }, piece('pawn', 'seat-piece'), h('strong', { class: 'seat-role' }, roleLabels[s.role]), h('div', { class: 'seat-badges' }, s.role === selfRole && h('span', { class: 'seat-badge', 'data-kind': 'self' }, '你'), s.role === room.hostRole && h('span', { class: 'seat-badge', 'data-kind': 'host' }, '房主')), h('p', { class: 'seat-status' }, s.kind === 'empty' ? '等候入席' : s.kind === 'bot' ? 'AI' : '已入席')))),
      h('div', { class: 'lobby-actions' }, host ? btn(empty ? 'AI 補位並開始' : '開始', () => command({ type: 'start' }), 'primary', !connected || busy) : p('等待房主開始', 'lobby-message'), btn('離桌', leaveRoom, 'secondary', busy)),
      p('空位由 AI 補上；開始後不再接受新玩家。', 'lobby-message'), p('房間建立後保留 6 小時；同一分頁可重新連線。', 'lobby-message'));
  }
  function leaveRoom() {
    openModal('離開這桌？', p(room?.status === 'lobby' ? '房主離開會關閉大廳；其他人離開會空出席位。' : '離開後可在同一分頁重連。你的席位保留，不會自動交給 AI。'), '離桌', async () => {
      if (room?.status === 'lobby') { const ok = await command({ type: 'leave' }); if (!ok) return; detachRoom(); game = null; }
      else { clearTimeout(pollTimer); room = null; game = null; sessionEpoch++; busy = false; syncing = false; }
      mode = 'local'; view = 'home'; render(true);
    });
  }
  function connectionBadge() { return h('span', { class: 'connection-status', 'data-state': connected ? 'connected' : 'offline', role: 'status' }, connected ? '已同步' : '重連中'); }
  function owns(id) { return mode === 'local' || selfRole === id; }
  function canAct() { return !busy && (mode !== 'online' || connected) && owns(E.currentActor(game)); }
  function botActor() {
    if (!game || game.phase !== 'playing' || mode === 'local') return null;
    const id = game.pending ? game.pending.to : E.currentActor(game);
    if (!id) return null;
    return mode === 'single' ? (id === selfRole ? null : id) : room?.seats.find(s => s.role === id)?.kind === 'bot' ? id : null;
  }
  function closeModal() { mobileMenuOpen = false; document.getElementById('modal-root').replaceChildren(); document.body.classList.remove('modal-open'); }
  function localAction(state, who, action) {
    const a = action;
    if (a.type === 'roll') return E.roll(state,who,a.round ?? state.round);
    if (a.type === 'project') return E.placeProject(state, who, a.projectId, a.zoneId, a.round ?? state.round);
    if (a.type === 'endTurn') return E.endTurn(state, who, a.round ?? state.round);
    if (a.type === 'settle') return E.settle(state, a.round ?? state.round);
    if (a.type === 'offer') return E.offer(state, { ...a, from: who });
    if (a.type === 'accept') return E.accept(state, a.offerId);
    if (a.type === 'decline') return E.decline(state, a.offerId, false);
    if (a.type === 'counter') return E.offer(E.decline(state, a.offerId, true), { ...a, from: who });
    throw new Error('無法執行此動作。');
  }
  function onlineAction(action, revision) {
    const { round, giveKey, giveQty, wantKey, wantQty, to, ...rest } = action;
    if (action.type === 'offer' || action.type === 'counter') return { ...rest, revision, ...(action.type === 'offer' ? {to} : {}), give:{key:giveKey,qty:giveQty}, want:{key:wantKey,qty:wantQty} };
    return { ...rest, revision };
  }
  async function command(action, message = '', automatic = false) {
    if (view === 'tutorial' && !(automatic && mode === 'online' && action.type === 'botStep')) return false;
    if (busy) return false;
    if (mode === 'online') {
      if (!credential || !room || !connected) { notify('請先重新連線'); return false; }
      busy = true; render(false);
      const epoch = sessionEpoch;
      try {
        const result = await N.request('/' + credential.code + '/action', { method: 'POST', token: credential.token, body: onlineAction(action, room.revision) });
        if (epoch !== sessionEpoch) return false;
        if (result.room) applyRoom(result.room); else if (action.type !== 'leave') throw new Error('房間資料未同步。');
        if (message) notify(message); return true;
      } catch (e) {
        if (epoch !== sessionEpoch) return false;
        if (!automatic || e.status !== 409) notify(e.message);
        if (!e.status || e.status >= 500) connected = false;
        // Never replay an uncertain mutation. Fetch current state next.
        return false;
      } finally { if (epoch === sessionEpoch) { busy = false; render(false); schedulePoll(); } }
    }
    try {
      const who = mode === 'single' ? selfRole : actor;
      if (['roll','project','endTurn','offer'].includes(action.type) && E.currentActor(game) !== who) throw new Error('尚未輪到你。');
      if (['accept','decline','counter'].includes(action.type) && game.pending?.to !== who) throw new Error('請由收到提案的人回應。');
      const previous = game; game = localAction(game, who, action); soundTransition(previous, game);
      const resolved = recordTradeResult(previous, game);
      selectedProject = null; selectedZone = null; counterOfferId = null;
      actor = mode === 'single' ? selfRole : E.currentActor(game) || who;
      if (['offer','counter'].includes(action.type)) tradeResult = null;
      if (!resolved && !game.pending) { tradeOpen = false; tradeResult = null; draft = newDraft(); closeModal(); }
      render(false); if (message) notify(message); scheduleBot(); return true;
    } catch (e) { notify(e.message); return false; }
  }
  function scheduleBot() {
    clearTimeout(botTimer);
    if (onboardingOpen || view === 'tutorial' || mode !== 'single' || !botActor()) return;
    const epoch = sessionEpoch;
    botTimer = setTimeout(() => {
      if (view === 'tutorial' || epoch !== sessionEpoch || mode !== 'single') return;
      const who = botActor(); if (!who) return;
      const a = B.choose(game, who, { humanRoles: [selfRole] });
      if (a.type === 'wait') return;
      try {
        const action = a.type === 'offer' ? { type:'offer',to:a.to,giveKey:a.give.key,giveQty:a.give.qty,wantKey:a.want.key,wantQty:a.want.qty } : a;
        const previous = game; game = localAction(game, who, action); soundTransition(previous, game); lastBotText = roleNames[who] + (a.type === 'project' ? '：' + projectNames[a.projectId] : a.type === 'offer' ? '提出交換' : a.type === 'accept' ? '接受交換' : a.type === 'decline' ? '保留資源' : '交棒');
        selectedProject = null; selectedZone = null;
        const resolved = recordTradeResult(previous, game);
        if (!game.pending) { counterOfferId = null; if (!resolved) { if (!mobileMenuOpen && !tradeOpen) closeModal(); } }
        actor = selfRole; render(false); scheduleBot();
      } catch (e) { notify('AI 暫停：' + e.message); }
    }, 850);
  }

  function select(id, options, value, handler) { const node = h('select', { id, onchange: handler }, options.map(([val, text]) => h('option', { value: val }, text))); node.value = value; return node; }
  function piece(name, cls = '', alt = '') { return h('img', { src: './pieces/' + name + '.svg', class: 'piece ' + cls, alt, draggable: false }); }
  function token(key, qty, cls = '') {
    const label = qty + ' ' + E.RESOURCES[key];
    return h('span', { class: 'prop-token ' + cls, 'data-resource': resourceColors[key], role: 'img', 'aria-label': label, title: label }, piece(resourceProps[key]), h('strong', {}, qty));
  }
  function costTokens(cost, holdings) {
    return h('span', { class:'tokenline', 'aria-label':'成本：' + costLabel(cost) }, Object.entries(cost).map(([key, quantity]) => {
      const short = holdings && holdings[key] < quantity;
      const chip = token(key, quantity, short ? 'is-short' : '');
      if (short) {
        chip.setAttribute('aria-label', E.RESOURCES[key] + '需' + quantity + '，持有' + holdings[key] + '，還缺' + (quantity - holdings[key]));
        chip.append(h('span', {class:'token-short', 'aria-hidden':true}, '!'));
      }
      return chip;
    }));
  }

  function inventory(id, cls = 'stash') {
    const i = E.ROLES.findIndex(r => r.id === id);
    return h('div', { class: cls, 'aria-label': role(id).name + '的資源' }, Object.keys(E.RESOURCES).map(k => token(k, game.holdings[i][k])));
  }
  function updateTrade(change, focusId) { tradeResult = null; sound('resource'); Object.assign(draft, change); render(false); if (focusId) document.getElementById(focusId)?.focus(); }
  function tradePanel() {
    if (tradeResult && !game.pending) {
      const {offer:o,accepted} = tradeResult;
      return h('section', {class:'prop-trade trade-outcome','aria-live':'polite'},
        h('h3', {}, accepted ? '交換完成' : roleNames[o.to] + '拒絕，資源未變'),
        p(roleNames[o.from] + '提出：' + o.giveQty + E.RESOURCES[o.giveKey] + '換' + o.wantQty + E.RESOURCES[o.wantKey]),
        p(accepted ? '雙方資源已更新，可返回選牌。' : '可以調整數量或換個對象，再試一次。'),
        h('div', {class:'trade-actions'}, canAct() && (accepted || !owns(o.from) || E.currentActor(game) !== o.from) && btn('繼續交換', () => { actor=E.currentActor(game); draft=newDraft(); tradeResult=null; render(false); }, 'secondary'), !accepted && canAct() && owns(o.from) && E.currentActor(game) === o.from && btn('調整提案', () => { actor=o.from; draft={...o}; tradeResult=null; render(false); })));
    }
    if (game.pending && counterOfferId !== game.pending.id) {
      const o = game.pending, canRespond = owns(o.to) && !busy && (mode !== 'online' || connected);
      return h('section', { class: 'prop-trade pending-offer', 'aria-labelledby': 'trade-title' }, h('h3', { id: 'trade-title' }, roleNames[o.to] + '回應'),
        h('div', { class: 'exchange-trays' }, h('div', { class: 'exchange-tray', 'data-role': o.from }, h('strong', {}, roleNames[o.from] + '交出'), token(o.giveKey, o.giveQty, 'large-token')), piece('pact', 'exchange-seal'), h('div', { class: 'exchange-tray', 'data-role': o.to }, h('strong', {}, roleNames[o.to] + '交出'), token(o.wantKey, o.wantQty, 'large-token'))),
        h('div', { class: 'trade-actions' }, canRespond ? [btn('接受', () => { actor = o.to; command({ type:'accept', offerId:o.id }, '交換完成'); }), btn('改價', () => { actor = o.to; counterOfferId = o.id; draft = { from:o.to, to:o.from, giveKey:o.wantKey, giveQty:o.wantQty, wantKey:o.giveKey, wantQty:o.giveQty }; render(false); }, 'secondary'), btn('拒絕', () => { actor = o.to; command({ type:'decline', offerId:o.id }, '未交換資源'); }, 'text')] : p('等待' + roleNames[o.to] + '回應')));
    }
    if (!draft || draft.from !== actor) draft = newDraft();
    const fields = giving => {
      const key = giving ? 'give' : 'want', owner = giving ? actor : draft.to;
      const holdings = game.holdings[E.ROLES.findIndex(r => r.id === owner)];
      return h('div', { class: 'exchange-tray', 'data-role': owner }, h('strong', {}, roleNames[actor] + (giving ? '交出' : '取得')),
        h('div', { class: 'resource-choices', 'aria-label': giving ? '交出資源' : '取得資源' }, Object.keys(E.RESOURCES).map(k => h('button', { id: key + '-' + k, type: 'button', class: 'resource-choice' + (draft[key + 'Key'] === k ? ' selected' : ''), 'aria-pressed': draft[key + 'Key'] === k, 'aria-label': (giving ? '交出' : '取得') + E.RESOURCES[k] + '，' + role(owner).name + '持有 ' + holdings[k], title: E.RESOURCES[k] + '：持有 ' + holdings[k], disabled: holdings[k] === 0, onclick: () => updateTrade({ [key + 'Key']: k, [key + 'Qty']: Math.min(draft[key + 'Qty'], holdings[k], 4) }, key + '-' + k) }, piece(resourceProps[k]), h('small', {}, E.RESOURCES[k] + ' ' + holdings[k])))),
        h('div', { class: 'token-counter' }, btn('−', () => updateTrade({ [key + 'Qty']: draft[key + 'Qty'] - 1 }, key + '-minus'), 'counter-minus', draft[key + 'Qty'] <= 1), token(draft[key + 'Key'], draft[key + 'Qty'], 'large-token'), btn('+', () => updateTrade({ [key + 'Qty']: draft[key + 'Qty'] + 1 }, key + '-plus'), 'counter-plus', draft[key + 'Qty'] >= Math.min(4, holdings[draft[key + 'Key']]))));
    };
    const invalid = draftReason();
    const root = h('section', { class: 'prop-trade', 'aria-labelledby': 'trade-title' }, h('h3', { id: 'trade-title' }, roleNames[actor] + '提案'),
      h('div', { class: 'partner-choices', 'aria-label': '交易對象' }, E.ROLES.filter(r => r.id !== actor).map(r => h('button', { type: 'button', class: 'partner-choice' + (draft.to === r.id ? ' selected' : ''), 'data-role': r.id, disabled: !!counterOfferId || busy, 'aria-pressed': draft.to === r.id, 'aria-label': '與' + r.name + '交易', onclick: () => { const holdings = game.holdings[E.ROLES.findIndex(x => x.id === r.id)]; const wantKey = holdings[draft.wantKey] > 0 ? draft.wantKey : Object.keys(E.RESOURCES).find(k => k !== draft.giveKey && holdings[k] > 0) || draft.wantKey; updateTrade({ to: r.id, wantKey, wantQty: Math.max(1, Math.min(draft.wantQty, holdings[wantKey], 4)) }); } }, piece('pawn'), roleNames[r.id]))),
      h('div', { class: 'exchange-trays' }, fields(true), piece('pact', 'exchange-seal'), fields(false)),
      invalid && p(invalid, 'trade-feedback'),
      h('div', {class:'trade-actions'}, btn(counterOfferId ? '送出改價' : '提案', () => command({ type:counterOfferId ? 'counter' : 'offer', ...(counterOfferId ? {offerId:counterOfferId} : {}), to:draft.to, giveKey:draft.giveKey, giveQty:draft.giveQty, wantKey:draft.wantKey, wantQty:draft.wantQty }, '等待對方回應'), 'primary', !!invalid || busy || (mode !== 'local' && actor !== selfRole) || (mode === 'online' && !connected))));
    ['give', 'want'].forEach((key, i) => { const tray = root.querySelectorAll('.exchange-tray')[i]; const minus = tray.querySelector('.counter-minus'), plus = tray.querySelector('.counter-plus'); minus.id = key + '-minus'; plus.id = key + '-plus'; minus.setAttribute('aria-label', (i ? '取得' : '交出') + '數量減一'); plus.setAttribute('aria-label', (i ? '取得' : '交出') + '數量加一'); });
    return root;
  }
  function cardReason(id) {
    const who = E.currentActor(game);
    if (busy || (mode === 'online' && !connected)) return '正在同步';
    if (who && !owns(who)) return '等待對方';
    return who ? E.projectReason(game, who, id) : '三位角色已完成，請結算本輪';
  }
  function selectCard(id, moveFocus) {
    const reason = cardReason(id);
    if (reason) { const pr=E.projects(game).find(p=>p.id===id); openModal(pr.name,[p(pr.effect),p('成本：'+costLabel(pr.cost)),p(reason,'trade-feedback')]); return; }
    selectedProject = id; selectedZone = null; sound('card'); render(false);
    if (moveFocus) {
      const target = document.querySelector('.map-slot.legal');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }
  function chooseZone(id) {
    if (!selectedProject) {
      const zone=E.ZONES.find(z=>z.id===id), owner=E.ROLES[E.ZONE_OWNERS[id]], building=game.buildings?.find(b=>b.zone===id);
      openModal(zone.name,[game.competitive && p(owner.name+' · 特產：'+E.RESOURCES[owner.specialty]),p('可放置的道具'),h('div',{class:'zone-kits'},[...zone.allowedProjectIds,...(game.competitive?['build']:[])].map(key=>h('span',{},piece(projectProps[key]),projectNames[key]))),game.competitive && p(building ? roleNames[building.actor]+'已投資；每輪取得'+E.RESOURCES[building.resource]+' +1。此處不能重複建設。' : '建設空位：投資者下輪起每輪取得'+E.RESOURCES[owner.specialty]+' +1。'),game.competitive && p('同輪先與地主國成交，再完成跨國項目，雙方繁榮各 +1。')]); return;
    }
    selectedZone = id; sound('select'); render(false);
    if (selectedProject) {
      const reason = E.placementReason(game, E.currentActor(game), selectedProject, id, game.round);
      if (reason) notify(reason);
      else {
        const confirmation = document.getElementById('confirm-placement');
        confirmation?.focus({ preventScroll: true });
        confirmation?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      }
    }
  }
  function worldBoard() {
    const current = E.currentActor(game), acted = current && game.acted[E.ROLES.findIndex(r => r.id === current)];
    const noCard = E.projects(game).every(pr => cardReason(pr.id));
    const validZone = selectedProject && selectedZone && !E.placementReason(game, current, selectedProject, selectedZone, game.round);
    const hint = game.competitive && !game.rolled ? (canAct() ? '先擲骰' : '等待先手擲骰') : game.pending ? (owns(game.pending.to) ? '回應交換' : '等待交換') : current && !owns(current) ? '等待' + roleNames[current] : selectedProject ? (validZone ? '確認放置' : '選落點') : !current ? '本輪結算' : acted ? '可結束回合' : noCard ? '先交換資源' : '選牌';
    return h('section', { class: 'map-stage', 'aria-label': '虛構多國群島遊戲板' },
      h('div', { class: 'world-board' }, (game.competitive ? window.ISLAND_BOARD?.createV3(h) : window.ISLAND_BOARD?.create(h)) || h('img', { class: 'board-map', src: './board-map.svg', alt: '三個虛構島嶼與六個功能區', draggable: false }),
        h('span', { class: 'map-hint', role: 'status' }, hint), h('div', { class: 'map-slots' }, E.ZONES.map(z => {
          const allowed = canAct() && !!selectedProject && !E.placementReason(game, E.currentActor(game), selectedProject, z.id, game.round);
          const placed = game.placements.filter(x => x.zone === z.id);
          return h('button', { type: 'button', class: 'map-slot' + (allowed ? ' legal' : selectedProject ? ' blocked' : '') + (selectedZone === z.id ? ' selected' : '') + (placed.length ? ' occupied' : ''), 'data-zone': z.id, 'aria-pressed': selectedZone === z.id, 'aria-label': z.name + (selectedProject ? (allowed ? '，可放置' : '，不可放置') : '，查看區域') + (placed.length ? '，已有 ' + placed.length + ' 個道具' : ''), title: z.name, onclick: () => chooseZone(z.id), ondragover: e => { if (selectedProject && !E.placementReason(game, E.currentActor(game), selectedProject, z.id, game.round)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } }, ondrop: e => { e.preventDefault(); if (selectedProject && e.dataTransfer.getData('text/plain') === selectedProject) chooseZone(z.id); } },
            piece(zoneProps[z.id], 'site-piece'), h('span', { class: 'slot-name' }, zoneNames[z.id]), allowed && h('span', { class: 'landing-mark', 'aria-hidden': true }, selectedZone === z.id ? '✓' : '+'),
            placed.length ? h('span', { class: 'slot-pieces', 'aria-hidden': true }, placed.map(x => h('span', { class: 'placed-piece ' + (x.round === game.round + 1 ? 'current' : 'past'), 'data-role': x.actor, title: '第 ' + x.round + ' 輪 · ' + role(x.actor).name + ' · ' + E.projects(game).find(q => q.id === x.project).name }, piece(projectProps[x.project]), h('small', {}, x.round)))) : null);
        }))));
  }
  function clearSelection() {
    const id = selectedProject;
    selectedProject = null; selectedZone = null; render(false);
    const card = id && document.getElementById('play-card-' + id);
    if (card && !card.disabled) card.focus({ preventScroll: true });
    else main.focus({ preventScroll: true });
  }
  function placementEffect(pr,zone,who) {
    const owner=zone && E.ROLES[E.ZONE_OWNERS[zone.id]], bonus=owner && owner.id!==who && game.partnerships.includes([who,owner.id].sort().join(':'));
    const effect=pr.id==='build' ? (owner ? '下輪起每輪'+E.RESOURCES[owner.specialty]+' +1' : '下輪起取得當地特產') : pr.id==='cooperate' ? '下輪損失 −1、補給 +1' : E.METRICS[pr.metric]+' +2';
    return '你繁榮 +'+(bonus?3:2)+' · '+effect+(bonus?' · 地主繁榮 +1':'');
  }
  function placementDetail() {
    const zone = E.ZONES.find(x => x.id === selectedZone), pr = E.projects(game).find(x => x.id === selectedProject);
    if (!pr) return null;
    const who = E.currentActor(game), expectedRound = game.round;
    const reason = mode === 'online' && !connected ? '連線中斷，請從選單重新連線' : !canAct() ? '請等候目前操作完成' : zone ? E.placementReason(game, who, pr.id, zone.id, expectedRound) : '';
    const confirmation = zone && !reason ? btn('確認放置', () => {
      if (selectedProject !== pr.id || selectedZone !== zone.id) { notify('選擇已變更，請重新確認'); return; }
      actor = who; command({ type:'project', projectId:pr.id, zoneId:zone.id, round:expectedRound }, projectNames[pr.id] + '完成');
    }) : null;
    if (confirmation) confirmation.id = 'confirm-placement';
    return h('section', { class: 'placement-preview ' + (zone ? 'placement-sheet' : 'placement-hint'), 'aria-label': '放置資訊' },
      h('div', { class: 'placement-content' },
        h('div', { class: 'selected-kit' }, piece(projectProps[pr.id]), h('strong', {}, projectNames[pr.id]), costTokens(pr.cost)),
        p(game.competitive ? placementEffect(pr,zone,who) : pr.effect + '；可選位置效果相同。', 'card-detail-effect'), p(zone ? '放在' + zone.name + (game.competitive ? '（' + E.ROLES[E.ZONE_OWNERS[zone.id]].name + (pr.id === 'build' ? '，收入歸你' : '') + '）' : '') : '點棋盤虛線框，或選下方位置。', 'place-target'),
        h('div', { class: 'compact-targets', 'aria-label': '選擇放置區域' }, E.ZONES.filter(z => !E.placementReason(game, who, pr.id, z.id, expectedRound)).map(z => {
          const b = btn(zoneNames[z.id], () => chooseZone(z.id), 'secondary', busy);
          b.setAttribute('aria-label', z.name + '，選擇此處');
          b.setAttribute('aria-pressed', String(z.id === selectedZone)); return b;
        })), reason && p(reason, 'error')),
      h('div', { class: 'placement-actions' }, confirmation || btn(busy ? '正在處理' : zone && reason ? '暫不可放置' : '先選位置', () => {}, 'primary', true), btn('取消', clearSelection, 'secondary', busy)));
  }

  function showLegend() { openModal('玩法與圖例', rulesNodes()); }
  function roundContent() {
    if (!game.competitive) return C.rounds[game.round];
    if (!game.rolled) return {title:'先擲骰',story:'由本輪先手擲骰一次，各國取得補給，公開本輪事件後再協商。',fact:'骰面等機率僅是遊戲設定，並非現實發生機率。',sourceIds:[],question:'本輪交換條件如何讓雙方受益？'};
    const event=E.EVENTS[game.event], base=C.rounds[event.topic];
    return {...base,...C.v3Events?.[game.event],title:event.name,story:(C.v3Events?.[game.event]?.story || base.story),fact:(C.v3Events?.[game.event]?.fact || base.fact)+' 骰面、損失與繁榮分數都是模擬規則。'};
  }
  function showEvent() {
    sound('card');
    const round = roundContent();
    openModal(round.title, [p(round.story), p(round.fact), h('div', { class: 'sources-strip' }, round.sourceIds.map(id => { const source = C.sources.find(x => x.id === id); return source && link(source.org, source.url); }))], null, null);
  }
  function showLog() {
    const note = h('textarea', { id: 'round-note', rows: 2, maxlength: 300, placeholder: '本輪的取捨…', oninput: e => { localNotes[game.round] = e.target.value; if (mode !== 'online') game = E.note(game, e.target.value); } }); note.value = localNotes[game.round];
    openModal('協商紀錄', [h('label', { for: 'round-note' }, roundContent().question + '（只在本機，不傳入房間）'), note, h('ol', { class: 'log-list' }, game.log.slice().reverse().map(entry => h('li', { class: 'log-entry' }, '第' + entry.round + '輪 · ' + entry.text)))], null, null);
  }

  function finishTurn() {
    const who = E.currentActor(game), expectedRound = game.round;
    if (!who || !canAct()) return;
    const go = () => { actor = who; command({ type:'endTurn', round:expectedRound }, '已交棒'); };
    if (!game.acted[E.ROLES.findIndex(r => r.id === who)]) openModal('本回合不出牌嗎？', p('本輪還沒放牌。確定保留資源？'), '保留資源並結束', go);
    else go();
  }

  function playerLabel(id) {
    if (mode === 'local') return roleNames[id];
    return roleNames[id] + (id === selfRole ? ' · 你' : mode === 'single' || room?.seats.find(s => s.role === id)?.kind === 'bot' ? ' · AI' : '');
  }
  function openTrade() {
    const current = E.currentActor(game);
    if (!game.pending && (!current || !canAct())) return;
    focusBeforeModal = document.activeElement; focusBeforeModalId = focusBeforeModal?.id;
    if (!game.pending) { actor = current; if (!draft || draft.from !== actor) { draft = newDraft(); tradeResult = null; } else if (!tradeResult && draftReason()) draft = newDraft(); }
    counterOfferId = null; tradeOpen = true; render(false);
  }
  function turnControls() {
    const current = E.currentActor(game), i = E.ROLES.findIndex(r => r.id === current);
    const needsTrade = !!game.pending || (current && canAct() && !game.acted[i] && E.projects(game).every(pr => cardReason(pr.id)));
    const exchange = btn(game.pending ? (owns(game.pending.to) ? '回應提案' : '查看提案') : '交換資源', openTrade, needsTrade ? 'primary' : 'secondary', !current || (!game.pending && (!canAct() || (game.competitive && !game.rolled))));
    exchange.id = 'mobile-exchange';
    const next = current ? btn('結束回合', finishTurn, game.acted[i] ? 'primary' : 'secondary', !!game.pending || !canAct() || (game.competitive && !game.rolled)) : btn('結算本輪', openSettlement, 'primary', busy || (mode === 'online' && !connected));
    next.id = 'mobile-end-turn';
    return h('div', { class: 'play-actionbar', 'aria-label': '回合操作' }, exchange, next);
  }
  function playHeader(owner) {
    const current = E.currentActor(game);
    const status = mode === 'online' && !connected ? '連線中斷' : busy ? '同步中' : game.pending ? (owns(game.pending.to) ? '收到提案' : '等待回應') : !current ? '本輪完成' : owns(current) ? (mode === 'local' ? roleNames[current] : '輪到你') : mode === 'single' ? '電腦回合' : '對方回合';
    const statusLabel = game.pending ? '等待' + roleNames[game.pending.to] + '回應交換提案' : current ? roleNames[current] + '的回合，' + status : status;
    return h('header', { class: 'play-topbar' }, h('span', { class: 'play-round', 'aria-label':'第' + (game.round + 1) + '輪，共' + E.totalRounds(game) + '輪' }, (game.round + 1) + ' / ' + E.totalRounds(game)), h('strong', { class: 'play-turn', role: 'status', 'aria-label':statusLabel }, status),
      playInventory(owner), game.competitive && h('button',{id:'roll-dice',type:'button',class:'v3-dice',disabled:game.rolled || !canAct(),onclick:()=>command({type:'roll'},'本輪補給與事件已公開'), 'aria-label':game.rolled?'本輪骰子 '+game.dice:'擲骰決定補給與事件'},game.rolled ? [h('span',{class:'v3-die-face','data-face':game.dice,'aria-hidden':true},Array.from({length:9},(_,i)=>h('span',{'data-pip':i+1}))),h('span',{},String(game.dice))] : '擲骰'),
      h('button', { id: 'mobile-more', type: 'button', class: 'play-menu', 'aria-label': '遊戲選單', onclick: showMobileMenu }, '選單'));
  }

  function showPlayers() {
    openModal('三席資源', h('div', { class: 'mobile-player-details' }, E.ROLES.map((r, i) => h('section', {}, h('h3', {}, playerLabel(r.id)), p((game.competitive ? '繁榮 '+game.scores[i]+' 分 · ' : '') + roleLabels[r.id] + (game.turnsDone[i] ? ' · 已交棒' : E.currentActor(game) === r.id ? ' · 本回合' : ' · 等候中')), inventory(r.id)))));
  }
  function playEvent() {
    const losses = E.shock(game);
    return h('button', { type: 'button', class: 'play-event', onclick: showMobileStatus, 'aria-label': (game.competitive ? (game.rolled ? E.EVENTS[game.event].name : '等待擲骰') : ['航運延誤', '通訊中斷', '協作考驗'][game.round]) + '，' + E.METRICS.map((name,i) => name + game.metrics[i] + '，結算減' + losses[i]).join('；') + '，查看詳情' },
      h('span', { class: 'play-event-name' }, h('strong', {}, (game.competitive ? (game.rolled ? E.EVENTS[game.event].name : '等待擲骰') : ['航運延誤', '通訊中斷', '協作考驗'][game.round])), null),
      h('span', { class: 'play-services' }, E.METRICS.map((name, i) => h('span', { 'aria-label': name + game.metrics[i] }, piece(metricProps[i]), h('small', {}, name), h('strong', {}, game.metrics[i]), h('small', {class:'service-loss'}, '−' + losses[i])))),
      h('span', {class:'play-goal'}, game.competitive ? '結算不能歸零' : '三輪後皆≥2'),
      (game.currentProtection || game.nextProtection) && h('small', {class:'play-protection'}, game.currentProtection ? '本輪保護' : '下輪保護'), h('span', {class:'play-event-detail', 'aria-hidden':true}, '事件'));
  }

  function showMobileStatus() {
    const round = roundContent(), losses = E.shock(game);
    openModal('本輪事件與狀態', [h('div', { class: 'mobile-status-details' }, E.METRICS.map((name, i) => p(name + ' ' + game.metrics[i] + ' / 6，結算 −' + losses[i]))), p(game.competitive ? '任一服務結算歸零，三國共同失敗。六輪後皆 ≥2，才比較各國繁榮；最高者勝出，可並列。' : '共同目標：三輪後三項服務都 ≥2。'), (game.currentProtection || game.nextProtection) && p(game.currentProtection ? '本輪協定保護生效。' : '協定下一輪生效。'), h('h3', {}, round.title), p(round.story), p(round.fact), h('div', { class: 'sources-strip' }, round.sourceIds.map(id => { const source = C.sources.find(x => x.id === id); return source && link(source.org, source.url); }))]);
  }
  function showMobileMenu() {
    const go = fn => () => { closeModal(); fn(); };
    openModal('遊戲選單', [p(mode === 'local' ? '同桌模式' : playerLabel(selfRole) + ' · ' + (mode === 'single' ? '單人' : '房號 ' + room?.code)), mode === 'online' && [connectionBadge(), !connected && btn('重新連線', go(syncRoom), 'secondary', syncing)], h('div', { class: 'mobile-menu-grid' }, btn('音效設定', () => { closeModal(); window.ISLAND_CONTROLS?.openSound(document.getElementById('mobile-more')); }, 'secondary'), btn('全螢幕', () => { closeModal(); window.ISLAND_CONTROLS?.toggleFullscreen(); }, 'secondary'), btn('圖例與玩法', showLegend, 'secondary'), btn('操作教學', go(startTutorial), 'secondary', busy), btn('協商紀錄', showLog, 'secondary'), btn('切換模式', go(() => navigate('home')), 'secondary'), mode === 'online' && btn('離桌', leaveRoom, 'text', busy)), p('v3.0.0 · 點卡牌、選位置、確認。', 'small')]);
    mobileMenuOpen = true;
  }
  function playInventory(owner) {
    const holdings = game.holdings[E.ROLES.findIndex(r => r.id === owner)];
    return h('button', { id:'play-inventory', type:'button', class:'play-inventory', 'aria-label': (mode === 'local' ? roleNames[owner] : '你的') + '資源，' + costLabel(holdings) + '，查看三席資源', onclick:showPlayers },
      h('strong', {}, mode === 'local' ? roleNames[owner] + '資源' : '你的資源'),
      h('span', {class:'play-stash'}, Object.entries(E.RESOURCES).map(([key,name]) => h('span', {class:'play-resource', 'data-resource':resourceColors[key]}, h('small', {}, name.slice(0,1)), h('span', {class:'resource-chip'}, piece(resourceProps[key]), h('strong', {}, holdings[key]))))));
  }
  function playHand() {
    const current = E.currentActor(game), i = E.ROLES.findIndex(r => r.id === current);
    const acted = i >= 0 && game.acted[i];
    const canChoose = (!game.competitive || game.rolled) && current && owns(current) && !acted && !game.pending && !busy && (mode !== 'online' || connected);
    const noAffordable = canChoose && E.projects(game).every(pr => !!cardReason(pr.id));
    const heading = mode === 'online' && !connected ? '連線中斷' : busy ? '同步中' : game.pending ? (owns(game.pending.to) ? '回應交換提案' : '等待對方回應') : !current ? '準備結算' : !owns(current) ? '等待其他玩家' : acted ? '已放置，可結束回合' : noAffordable ? '先交換資源' : '選一張牌';
    const help = noAffordable ? '虛線籌碼表示不足' : canChoose ? '每輪一張' : '';
    return h('section', { class:'play-hand', 'aria-labelledby':'hand-title' }, h('div', {class:'play-hand-heading'}, h('h2', {id:'hand-title'}, heading), h('small', {}, help)),
      h('div', {class:'play-cards'}, E.projects(game).map(pr => {
        const reason = cardReason(pr.id);
        const limit = game.used.includes(pr.id) && pr.id !== 'build' ? '本輪已用' : pr.id === 'cooperate' && game.round === E.totalRounds(game)-1 ? '末輪停用' : '';
        const holdings = canChoose ? game.holdings[i] : null;
        const missing = holdings && Object.entries(pr.cost).filter(([k,q]) => holdings[k] < q);
        const missingLabel = missing?.length ? '；' + missing.map(([k,q]) => E.RESOURCES[k] + '需' + q + '、持有' + holdings[k]).join('；') : '';
        return h('button', { id:'play-card-' + pr.id, type:'button', class:'play-card' + (reason ? ' is-unavailable' : ''), 'data-project':pr.id, disabled:busy, draggable:!reason, 'aria-pressed':selectedProject === pr.id, 'aria-label':pr.name + '，成本' + costLabel(pr.cost) + '，' + pr.effect + (reason ? '，' + reason : '') + missingLabel, onclick:() => selectCard(pr.id,true),
          ondragstart:e => { selectedProject = pr.id; selectedZone = null; e.dataTransfer.setData('text/plain', pr.id); e.dataTransfer.effectAllowed = 'move'; document.querySelectorAll('.map-slot').forEach(node => { const legal = !E.placementReason(game, current, pr.id, node.dataset.zone, game.round); node.classList.toggle('legal', legal); node.classList.toggle('blocked', !legal); }); },
          ondragend:e => { const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.map-slot'); if (target && selectedProject === pr.id && !E.placementReason(game, E.currentActor(game), pr.id, target.dataset.zone, game.round)) chooseZone(target.dataset.zone); else render(false); } },
          h('span', {class:'play-card-identity'}, piece(projectProps[pr.id]), h('strong', {}, projectNames[pr.id])),
          h('span', {class:'play-card-effect' + (limit ? ' card-limit' : '')}, limit || (pr.id === 'cooperate' ? '下輪衝擊 −1、補給 +1' : pr.id === 'build' ? '每輪產出 +1' : E.METRICS[pr.metric] + ' +' + pr.amount)),
          costTokens(pr.cost, holdings));
      })));
  }
  function gameView() {
    const current = E.currentActor(game), owner = mode === 'local' ? current || actor : selfRole;
    return h('div', {class:'game-surface' + (game.competitive ? ' v3-surface' : '')}, h('h1', {class:'sr-only'}, '島嶼韌性'),
      h('div', {class:'play-orientation'}, '請橫放手機'), playHeader(owner),
      game.competitive && h('div',{class:'v3-statusband'},h('div',{class:'v3-scoreboard','aria-label':'各國繁榮'},E.ROLES.map((r,i)=>h('button',{type:'button',class:'v3-country' + (E.currentActor(game) === r.id ? ' is-current' : ''),'data-role':r.id,'aria-label':playerLabel(r.id)+'，繁榮 '+game.scores[i]+' 分',onclick:showPlayers},r.name,h('strong',{},game.scores[i]),h('small',{},'分')))),playEvent()),
      h('div', {class:'play-workspace'}, h('section', {class:'play-board-area'}, !game.competitive && playEvent(), worldBoard()),
        h('aside', {class:'play-command', 'aria-label':'卡牌與操作'}, h('div', {class:'play-command-body'}, selectedProject ? placementDetail() : playHand()), !selectedProject && turnControls())));
  }

  function openModal(title, nodes, confirmText, onConfirm, onDismiss) {
    mobileMenuOpen = false;
    const root = document.getElementById('modal-root');
    if (!root.firstChild && document.activeElement !== document.body) { focusBeforeModal = document.activeElement; focusBeforeModalId = focusBeforeModal?.id; }
    const close = () => { mobileMenuOpen = false; root.replaceChildren(); document.body.classList.remove('modal-open'); if (onDismiss) onDismiss(); const returnTo = (focusBeforeModalId && document.getElementById(focusBeforeModalId)) || focusBeforeModal; if (returnTo?.isConnected) returnTo.focus({ preventScroll: true }); else main.focus({ preventScroll: true }); };
    const dialog = h('div', { class: 'modal' + (nodes?.classList?.contains('prop-trade') ? ' trade-sheet' : ''), role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'modal-title', tabindex: -1 }, h('h2', { id: 'modal-title' }, title), nodes, h('div', { class: 'inline-actions' }, confirmText && btn(confirmText, () => { close(); onConfirm(); }), btn('返回地圖', close, 'secondary')));
    if (nodes?.classList?.contains('prop-trade')) { const actions = nodes.querySelector('.trade-actions'); if (actions) dialog.querySelector('.inline-actions').prepend(actions); }
    const backdrop = h('div', { class: 'modal-backdrop', onkeydown: e => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'Tab') { const controls = Array.from(dialog.querySelectorAll('button, input, select, textarea, a[href]')).filter(x => !x.disabled && x.getClientRects().length > 0); const first = controls[0], last = controls[controls.length - 1]; if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && (document.activeElement === last || document.activeElement === dialog)) { e.preventDefault(); first.focus(); } }
    } }, dialog);
    root.replaceChildren(backdrop); document.body.classList.add('modal-open'); dialog.focus();
  }
  function confirmReset(fn) { openModal('要重新開始嗎？', p('目前這局的紀錄會清除。若已完成遊戲，可先下載協商紀錄。'), '清除並開始', fn); }
  function roundActions(number) {
    const values = number === 1 ? [4,4,4] : game.rounds.find(r => r.number === number - 1)?.after?.slice();
    if (!values) return null;
    const items = game.placements.filter(x => x.round === number).map(x => {
      const pr = E.projects(game).find(p => p.id === x.project);
      let effect = pr.id === 'build' ? '建設完成，下輪起領取當地特產' : '準備下輪保護與補給';
      if (Number.isInteger(pr.metric)) { const before = values[pr.metric]; values[pr.metric] = Math.min(6,before + pr.amount); effect = E.METRICS[pr.metric] + ' +' + (values[pr.metric] - before) + (values[pr.metric] === 6 ? '（上限6）' : ''); }
      return h('li', {}, h('strong', {}, playerLabel(x.actor)), ' · ' + projectNames[x.project] + ' · ' + effect);
    });
    E.ROLES.forEach((r,i) => { if (!game.placements.some(x => x.round === number && x.actor === r.id) && (game.rounds.some(x => x.number === number) || (number === game.round + 1 && game.turnsDone[i]))) items.push(h('li', {}, h('strong', {}, playerLabel(r.id)), ' · 保留資源')); });
    return h('ul', {class:'round-actions','aria-label':'第' + number + '輪行動'}, items);
  }
  function openSettlement() {
    const expected = game.round, losses = E.shock(game);
    openModal('第 ' + (expected + 1) + ' 輪結算', [roundActions(expected + 1), h('div', { class: 'settlement-strip' }, E.METRICS.map((name, i) => h('div', { class: 'settlement-row', 'aria-label': name + '：' + game.metrics[i] + ' 減 ' + losses[i] + ' 等於 ' + Math.max(0, game.metrics[i] - losses[i]) }, piece(metricProps[i]), h('strong', {}, game.metrics[i]), h('span', {}, '− ' + losses[i]), h('span', {}, '='), h('strong', {}, Math.max(0, game.metrics[i] - losses[i])))))], expected < E.totalRounds(game)-1 && !(game.competitive && game.metrics.some((v,i)=>v-losses[i]<=0)) ? '下一輪' : '看結果', () => command({type:'settle',round:expected}));
  }
  function table(headers, rows) { return h('div', { class: 'table-scroll' }, h('table', { class: 'game-table' }, h('thead', {}, h('tr', {}, headers.map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, rows.map(row => h('tr', {}, row.map(x => h('td', {}, x))))))); }
  function rulesNodes() {
    return [p('三個虛構國家：海港國擅長物資、工業國擅長技術、商業國擅長預算。單人點一次即開始；另外兩國由電腦操作。連線最多三人，同桌則共用裝置。手機需橫放。'),
      h('h3',{},'每輪怎麼玩'),p('共六輪，每輪先手擲骰一次。每國本職補給 +2，骰子另讓各國取得一種資源 +1，並決定公開事件。你可以先交易，再出一張牌：點卡牌、選地圖位置、確認。完成後按結束回合；三國都完成再結算。可以保留資源而不出牌。每類公共項目一輪只能使用一次，建設可以在不同空位進行。'),
      h('h3',{},'合作，也要爭取自己的獲利'),p('每次出牌繁榮 +2。先與另一國成交，再於同輪到該國落點完成項目，雙方繁榮另各 +1。交易本身不加分，來回交換不會刷分。建設佔用落點，每國最多兩處；下輪起每輪取得該國特長資源 +1，可投資外國以補足自己缺少的資源。'),
      h('h3',{},'公平交易'),p('雙方庫存、付出與取得的資源公開。接收者可接受、拒絕或改價；接受後才交換。公平不等於數量相同，而是資訊透明、雙方自願、條件說得清楚。本作不代表 Fairtrade 商品認證。'),
      table(['卡牌','成本','效果'],[...E.PROJECTS,E.BUILD].map(x=>[x.name,costLabel(x.cost),x.effect])),
      h('h3',{},'贏的條件'),p('民生、通訊與信任初始 4、上限 6。任一項在結算歸零，全體失敗。六輪後三項都至少 2，繁榮分數最高的國家獲勝，可並列。因此只顧自己建設，可能讓所有人一起失敗。合作卡下一輪每項衝擊 −1、各國本職補給額外 +1，末輪停用。'),
      p('所有國家、骰子機率、損失與分數是教學設定。真實國際情勢請見事件與資料頁；遊戲勝負不是學習成績。單人與同桌進度在本頁，重新整理會清除；連線房間保留六小時。')];
  }
  function guideView() {
    return shell(head('可直接使用的 50 分鐘課堂方案', '活動企劃與遊戲規則', '讓遊戲中的取捨，回到國際情勢的理解與證據。', h('div', { class: 'inline-actions' }, btn('下載活動企劃', () => download('島嶼韌性_活動企劃.txt', guideText()), 'secondary'), btn('列印本頁', () => window.print(), 'text'))),
      h('div', { class: 'guide-layout' }, h('aside', { class: 'guide-nav' }, h('strong', {}, '教師準備清單'), h('ul', {}, h('li', {}, '每組一台手機或電腦'), h('li', {}, '投影設備（選用）'), h('li', {}, '紙筆與角色分工'), h('li', {}, '先試玩固定課堂劇本')), btn(game || room ? '回到目前遊戲' : '選擇玩法', () => navigate(game || room ? 'game' : 'home'), 'primary')),
        h('article', { class: 'prose guide-content' }, C.guide.map(section => h('section', {}, h('h2', {}, section.title), p(section.text))), h('section', {}, h('h2', {}, '完整遊戲規則'), rulesNodes()), h('section', {}, h('h2', {}, '學習成果如何評量'), table(['面向', '0 分', '1 分', '2 分'], [['跨國因果', '未指出關聯', '只說出單一影響', '說出國外事件、跨境系統與民生連結'], ['證據', '沒有來源', '來源或適用範圍不清楚', '引用兩筆來源並辨認適用範圍'], ['取捨', '只說想贏', '說出資源支出', '比較受益、代價與未解決需求'], ['不確定性', '將推測當成事實', '知道有未知', '指出未知及需要的額外證據']]), p('以上 8 分規準供教師觀察，與遊戲指標、課程實際成績和本次作業加分不同；教學成效尚待課堂試行驗證。')))));
  }
  function sourcesView() {
    const games = [
      ['CATAN', '骰子產出、資源協商與落點選擇的設計參考；本作另設共同安全與個人繁榮。', 'https://www.catan.com/catan'],
      ['Splendor', '資源籌碼、精簡成本與投資產生持續收益的設計參考。', 'https://www.spacecowboys-games.com/game/splendor/'],
      ['Pandemic', '有限行動與角色合作；本作保留資源協商。', 'https://www.zmangames.com/game/pandemic/'],
      ['Daybreak', '政策投資、韌性及國際合作的取捨。', 'https://www.daybreakgame.org/how-to-play'],
      ['Forbidden Island', '短回合與直觀的共同危機。', 'https://gamewright.com/product/Forbidden-island'],
      ['Spirit Island', '角色互補與立即、延後效果的差異。', 'https://shop.greaterthangames.com/products/spirit-island'],
      ['救災決策60秒', '教育部教材先例：角色、事件與教師復盤。非本次已證實市售商品。', 'https://www.moe.gov.tw/News_Content.aspx?n=9E7AC85F1954DDA8&s=E336B1D8A31FF169']
    ];
    return shell(head('查閱日期 · 2026.11.30', '研究與資料來源', '事實用來理解背景，虛構情境用來練習決策，遊戲數值只是一套公開的教學規則。'),
      h('div', { class: 'notice' }, h('strong', {}, '怎麼讀這些資料？'), ' 真實來源支持跨境依存的背景，不支持遊戲中的點數、發生機率或政策成效。來源頁可能更新，需留意資料年度。'),
      h('h2', {}, '國際情勢背景'), h('div', { class: 'source-list' }, C.sources.map(s => h('article', { class: 'source-item' }, p(s.org + ' · ' + s.date, 'eyebrow'), h('h3', {}, link(s.title, s.url)), p(s.summary)))),
      h('div', { class: 'section-heading' }, h('h2', {}, '桌遊機制參考')), table(['作品', '借鏡方向（本案設計判斷）', '一手來源'], games.map(([name, desc, url]) => [name, desc, link('官方介紹與規則', url)])),
      h('div', { class: 'prose' }, h('h2', {}, '為什麼安排復盤與新情境題？'), p('Tsai 等人（2020）的洪災教學遊戲研究，以及 Roozenbeek 等人（2021）的測驗效應研究，提供設計參考。本活動仍須實際試玩與課堂評估，不能僅因採用桌遊就宣稱有效。'), link('洪災遊戲研究 · DOI', 'https://doi.org/10.1016/j.ijdrr.2019.101393'), h('br'), link('測驗效應研究 · DOI', 'https://doi.org/10.1177/0013164420940378')),
      p('本作使用原創情境、規則與視覺；不重製商業桌遊卡牌或整套規則。遊戲不收集姓名、學號或問答上傳。連線房間的棋盤與交易儲存於伺服器，建立 6 小時後不可再存取並於後續請求清理；分頁僅保存重連用的席位憑證。託管平台可能有必要的存取紀錄。', 'section-note'));
  }
  function quizView() {
    const items = quizType === 'post' ? C.postQuiz : C.quiz;
    const form = h('form', { class: 'quiz', onsubmit: e => { e.preventDefault(); if (quizValues.filter(x => Number.isInteger(x)).length !== items.length) { notify('請完成三題再繼續。'); return; } if (quizType === 'pre') { preAnswers = quizValues.slice(); startGame(); } else { postAnswers = quizValues.slice(); navigate('result'); } } });
    items.forEach((q, i) => form.append(h('fieldset', { class: 'quiz-question' }, h('legend', {}, (i + 1) + '. ' + q.question), h('div', { class: 'quiz-options' }, q.options.map((text, k) => h('label', { class: 'radio-option' }, h('input', { type: 'radio', name: 'quiz-' + i, value: k, required: true, checked: quizValues[i] === k, onchange: () => { quizValues[i] = k; } }), text))))));
    form.append(h('button', { class: 'button primary', type: 'submit' }, quizType === 'pre' ? '完成前測，開始遊戲' : '完成後測，查看學習回顧'));
    return shell(head(quizType === 'pre' ? '活動開始前 · 3 題概念檢視' : '活動結束後 · 換個情境想一想', quizType === 'pre' ? '你會如何判斷？' : '把判斷，帶到新的情境。', '不記名、不上傳。這不是政治立場測驗，也不影響遊戲資源。'), form);
  }
  function resultView() {
    if (!game || game.phase !== 'finished') return homeView();
    const result = E.outcome(game);
    const reflect = h('textarea', { id: 'reflection', rows: 4, maxlength: 1000, placeholder: '例如：讀到國際消息時，我會先找原始資料與影響範圍，再決定要不要轉傳。', oninput: e => { reflection = e.target.value; } }); reflect.value = reflection;
    const correct = (items, values) => values ? values.reduce((total, val, i) => total + Number(val === items[i].answer), 0) : null;
    return shell(h('section', { class: 'result-hero' }, p('完成 ' + game.rounds.length + ' 輪 · ' + E.SCENARIOS[game.scenario].code, 'eyebrow'), h('h1', {}, result.title), p('你們完成了 ' + game.tradeCount + ' 筆交換。重要的除了最後剩下什麼，還有你們如何一起做決定。'), h('div', { class: 'result-grid' }, E.METRICS.map((name, i) => h('div', { class: 'feedback-item' }, h('strong', {}, name), h('div', { class: 'status-number' }, game.metrics[i], ' / 6'), p(game.metrics[i] >= 2 ? '達到基本服務目標' : '仍需投入與協調', 'small'))))),
      game.competitive && [h('h2',{},'各國繁榮'),table(['國家','繁榮','結果'],E.ROLES.map((r,i)=>[playerLabel(r.id),game.scores[i],result.reached ? result.winners.includes(r.id)?'勝出':'完成合作':'共同目標未達成']))],
      h('h2', {}, '把每一輪攤開來看'), table(['回合', '民生', '通訊', '信任', '執行專案', '當時的取捨'], game.rounds.map(r => ['第' + r.number + '輪', r.after[0], r.after[1], r.after[2], r.projects.map(id => E.projects(game).find(x => x.id === id).name).join('、') || '未執行', localNotes[r.number - 1] || r.note || '—'])),
      game.rounds.map(r => h('details', {class:'round-recap'}, h('summary', {}, '第' + r.number + '輪：誰做了什麼'), roundActions(r.number))),
      h('section', { class: 'prose' }, h('h2', {}, '從遊戲，回到現實'), h('ol', {}, h('li', {}, '找出一條「國外事件 → 跨境系統 → 日常生活」的因果鏈。'), h('li', {}, '如果重來，你會修改哪一筆交換？讓誰先等待？'), h('li', {}, '引用兩筆資料，說明一項這套遊戲沒有納入的現實因素。')), h('label', { for: 'reflection' }, '我的可執行行動（選填，最多 1000 字元）'), reflect),
      postAnswers ? h('section', { class: 'prose' }, h('h2', {}, '概念檢視'), p((preAnswers ? '前測 ' + correct(C.quiz, preAnswers) + '/3 · ' : '本局未做前測 · ') + '後測 ' + correct(C.postQuiz, postAnswers) + '/3。三題檢視不能單獨證明學習成效。'), C.postQuiz.map((q, i) => h('details', {}, h('summary', {}, (i + 1) + '. ' + (postAnswers[i] === q.answer ? '判斷正確' : '再想一想')), p('正確概念：' + q.options[q.answer]), p(q.explanation)))) : h('div', { class: 'notice' }, h('h2', {}, '換一個情境，試試你的判斷'), p('用三題新情境檢視因果、證據與合作觀念。'), btn('完成 3 題後測', () => { quizType = 'post'; quizValues = []; navigate('quiz'); })),
      h('div', { class: 'inline-actions' }, btn('下載協商紀錄', () => download('島嶼韌性_協商紀錄.txt', reportText())), btn('列印成果', () => window.print(), 'secondary'), btn('再玩一次', () => navigate('home'), 'text')),
      h('details', { class: 'history-list' }, h('summary', {}, '查看完整協商過程'), h('ol', { class: 'log-list' }, game.log.map(e => h('li', { class: 'log-entry' }, '第' + e.round + '輪 · ' + e.text)))),
      p('結果只代表本教學模型的表現，不代表真實應變能力或課程分數。重新整理前請下載需要的紀錄。', 'section-note'));
  }
  function guideText() { return ['島嶼韌性｜活動企劃 v3.0.0',...C.guide.flatMap(s=>[s.title,s.text]),...rulesNodes().map(n=>n.textContent),'資料來源',...C.sources.map(s=>s.org+' '+s.title+' '+s.url)].join('\n\n'); }
  function reportText() { return ['島嶼韌性｜本次協商紀錄', '規則 ' + E.VERSION + ' · ' + E.SCENARIOS[game.scenario].code, E.outcome(game).title, E.METRICS.map((n, i) => n + '：' + game.metrics[i] + '/6').join('；'), '\n每輪取捨', ...game.rounds.map(r => '第' + r.number + '輪：' + (localNotes[r.number - 1] || r.note || '未填寫')), '\n協商過程', ...game.log.map(e => '第' + e.round + '輪 · ' + e.text), '\n我的可執行行動', reflection || '未填寫', '\n概念檢視作答（選項索引從1起算）', '前測：' + (preAnswers ? preAnswers.map(v => v + 1).join('、') : '未作答'), '後測：' + (postAnswers ? postAnswers.map(v => v + 1).join('、') : '未作答'), '\n本紀錄來自原創教學模擬，不代表真實政策效果、國家現況或正式學習成績。'].join('\n'); }
  function download(name, text) { const blob = new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' }); const url = URL.createObjectURL(blob); const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500); notify('已準備下載檔案。'); }
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.view)));
  window.addEventListener('beforeunload', e => { if (mode !== 'online' && game && game.phase === 'playing' && (game.log.length || game.notes.some(Boolean))) { e.preventDefault(); e.returnValue = ''; } });
  view = 'home';
  window.addEventListener('online', () => { if (mode === 'online') syncRoom(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && mode === 'online') syncRoom(); });
  render(false);
})();
