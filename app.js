(function () {
  'use strict';
  const E = window.ISLAND_ENGINE, C = window.ISLAND_CONTENT, B = window.ISLAND_BOT, N = window.ISLAND_NET;
  const main = document.getElementById('main');
  const GP = window.ISLAND_GAMEPLAY;
  const actions = new GP.GameActionDispatcher(E);
  const turns = new GP.TurnPresenter(E);
  const allocationDraft = new GP.AllocationDraft();
  const motion = window.ISLAND_UI ? new window.ISLAND_UI.MotionController({document,engine:E}) : null;
  let allocationOwner = null, rollNotice = null, rollNoticeOpen = false;
  let diceThrowActive = false, dicePromptKey = null;
  const diceThrow = window.ISLAND_DICE ? new window.ISLAND_DICE.DiceThrowController({document,audio:window.ISLAND_AUDIO}) : null;
  let cardDrag = null;
  const autoFlow = new GP.AutoAdvanceCountdown();
  let autoFlowTimer, drawChoiceOpen = false, knowledgeOpen = false, roundPreparationKey = null;
  const sound = name => window.ISLAND_AUDIO?.play(name);
  // Compare confirmed state, not renders: polling and rejected requests stay silent.
  function soundTransition(before, after) {
    if (!before || !after || view === 'tutorial') return;
    const owner=mode==='local'?(E.currentActor(after)||actor):selfRole;
    const animationOwner=mode==='local'?(E.currentActor(before)||actor):selfRole;
    motion?.capture(before,after,{owner:animationOwner,sessionKey:String(sessionEpoch)});
    if(before.round!==after.round && rollNotice) { rollNotice=null; if(rollNoticeOpen) closeModal(); }
    rollNotice=turns.rollReceipt(before,after,owner)||rollNotice;
    if (before.phase !== after.phase && after.phase === 'finished') { sound(E.outcome(after).reached ? 'victory' : 'finish'); return; }
    if (after.competitive && !before.rolled && after.rolled) { if(!diceThrowActive) sound('dice'); return; }
    if (before.round !== after.round) { sound('event'); return; }
    if ((after.placements?.length || 0) > (before.placements?.length || 0)) { sound(after.placements[after.placements.length - 1].project); return; }
    if ((after.tradeCount || 0) > (before.tradeCount || 0)) { sound('trade'); return; }
    if (after.pending && after.pending.id !== before.pending?.id) { sound('offer'); return; }
    if (E.currentActor(before) !== E.currentActor(after)) sound('turn');
  }
  let game = null, view = 'home', actor = 'civil', scenario = 'cards', draft = null;
  let quizType = 'pre', quizValues = [], preAnswers = null, postAnswers = null, reflection = '';
  let toastTimer, focusBeforeModal, focusBeforeModalId, botTimer, pollTimer;
  let setupRole = 'civil', setupExpanded = false;
  let mode = 'local', selfRole = 'civil', room = null, credential = N.saved(), connected = false, busy = false, syncing = false;
  let tradeResult = null;
  let chosenMode = null, counterOfferId = null, localNotes = ['', '', ''], lastBotText = '', lobbyError = '';
  let sessionEpoch = 0;
  let selectedProject = null, selectedZone = null, tradeOpen = false, mobileMenuOpen = false;
  const tutorialKey = 'island-tutorial-v7';
  let onboardingOpen = false, tutorialMemory = false;
  let tutorialNode = null, tutorialReturn = 'home';
  function tutorialSeen() { if (tutorialMemory) return true; try { return ['completed', 'skipped'].includes(localStorage.getItem(tutorialKey)); } catch { return false; } }
  function rememberTutorial(value) { tutorialMemory = true; try { localStorage.setItem(tutorialKey, value); } catch { /* Private browsing can still play. */ } }
  function startOnboarding() {
    if (busy) { notify('請等目前操作完成'); return; }
    clearTimeout(botTimer); tradeOpen = false; closeModal(); onboardingOpen = true;
    const finish = completed => { rememberTutorial(completed ? 'completed' : 'skipped'); onboardingOpen = false; closeModal(); render(false); scheduleBot(); };
    const show=()=>openModal('新手教學',node,null,null,()=>{rememberTutorial('skipped');onboardingOpen=false;scheduleBot();});
    const node = window.ISLAND_ONBOARDING.mount({h,onExit:finish,onKnowledge:id=>showCardKnowledge(id,{onReturn:show,closeLabel:'返回教學',inOnboarding:true}),liveRoom:!!room,returnLabel:game?'繼續遊玩':'返回首頁'});
    show();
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
  const projectProps = Object.fromEntries(E.projects({cardMode:true,competitive:true}).map(project=>[project.id,project.piece]));
  const projectNames = Object.fromEntries(E.projects({cardMode:true,competitive:true}).map(project=>[project.id,project.name]));
  const resourceProps = { m: 'crate', t: 'tools', b: 'coins' };
  const metricProps = ['home', 'signal', 'trust'];
  const roleNames = Object.fromEntries(E.ROLES.map(role=>[role.id,role.name]));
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
  function navigate(next) { if(next!=='game'){diceThrow?.destroy();diceThrowActive=false;} if (next === 'tutorial') { startTutorial(); return; } if (view === 'tutorial') { tutorialNode = null; if (!tutorialSeen()) rememberTutorial('skipped'); } if (onboardingOpen) { onboardingOpen = false; closeModal(); } view = next === 'game' && room?.status === 'lobby' ? 'lobby' : next; render(true); if (view === 'game') scheduleBot(); }
  function render(focus) {
    if (!E || !C) { main.replaceChildren(p('內容載入未完成，請重新整理後再試。')); return; }
    if (view === 'tutorial' && main.firstChild === tutorialNode) return;
    const screens = { tutorial: () => tutorialNode, welcome: welcomeView, lobby: lobbyView, home: homeView, game: game ? (game.phase === 'finished' ? resultView : gameView) : homeView, guide: guideView, sources: sourcesView, quiz: quizView, result: resultView };
    cardDrag?.cancel();
    main.replaceChildren((screens[view] || homeView)());
    if (!rollNotice && !onboardingOpen && !diceThrowActive) motion?.flush(main);
    document.body.classList.toggle('board-mode', view === 'tutorial' || (view === 'game' && game && game.phase === 'playing'));
    document.body.classList.toggle('tutorial-mode', view === 'tutorial');
    document.querySelectorAll('[data-view]').forEach(b => { const selected = b.dataset.view === view; b.classList.toggle('active', selected); if (selected) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (focus) { main.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: 'instant' }); }
    if (window.ISLAND_ONBOARDING && view === 'game' && game?.phase === 'playing' && !busy && !tutorialSeen() && !onboardingOpen) queueMicrotask(() => { if (view === 'game' && game?.phase === 'playing' && !busy && !tutorialSeen() && !onboardingOpen) startTutorial(); });
    if (rollNotice && !diceThrowActive && !rollNoticeOpen && !onboardingOpen && !knowledgeOpen && view==='game' && !tradeOpen) queueMicrotask(() => { if(rollNotice && !diceThrowActive && !rollNoticeOpen && !onboardingOpen && !knowledgeOpen && !tradeOpen && view==='game') showRollReceipt(); });
    if (diceThrow && view==='game' && game?.cardMode && game.prepared && !game.drawPending?.length && !game.rolled && canAct() && tutorialSeen() && !onboardingOpen && !mobileMenuOpen && dicePromptKey!==sessionEpoch+':'+game.round) queueMicrotask(()=>{ if(view==='game' && game?.cardMode && game.prepared && !game.drawPending?.length && !game.rolled && canAct() && !onboardingOpen && !document.body.classList.contains('modal-open')) launchDice(); });
    if (tradeOpen && game && game.phase === 'playing') openModal('資源交換', tradePanel(), null, null, () => { tradeOpen = false; scheduleBot(); });
    if (view==='game' && game?.phase==='playing' && game.cardMode && !game.allocationPending?.length && !onboardingOpen && tutorialSeen()) {
      const epoch=sessionEpoch, expectedRound=game.round, key=epoch+':'+expectedRound;
      if (!game.prepared && canAct() && roundPreparationKey!==key && !document.body.classList.contains('modal-open')) {
        roundPreparationKey=key;
        queueMicrotask(async()=>{ if(epoch===sessionEpoch&&view==='game'&&game?.round===expectedRound&&!game.prepared&&!busy) { const ok=await command({type:'prepareRound',round:expectedRound},'',true); if(epoch!==sessionEpoch)return;if(!ok){roundPreparationKey=null;notify('本輪尚未準備完成，請按領取補給重試。');} } });
      }
      if (game.drawPending?.some(owns) && !drawChoiceOpen && !busy && !document.body.classList.contains('modal-open')) queueMicrotask(showDrawChoice);
    }
    scheduleAutoFlow();
  }
  function shell(...children) { return h('div', { class: 'shell page' }, children); }
  function head(eyebrow, title, description, action) { return h('div', { class: 'screen-head' }, h('div', {}, p(eyebrow, 'eyebrow'), h('h1', {}, title), p(description)), action); }
  function newDraft(from = actor) { return new GP.TradeDraft(E,from).value; }
  function draftReason(d = draft) { return GP.TradeDraft.reason(E,game,d,{counter:!!counterOfferId}); }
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
  function startGame() { autoFlow.clear(); roundPreparationKey=null; drawChoiceOpen=false; diceThrow?.destroy(); diceThrowActive=false; dicePromptKey=null; sessionEpoch++; clearTimeout(botTimer); game = E.newGame(scenario,{allocationRoles:mode==='single'?[selfRole]:E.ROLES.map(r=>r.id)}); allocationOwner=null; rollNotice=null; rollNoticeOpen=false; actor = mode === 'single' ? selfRole : 'civil'; draft = newDraft(); selectedProject = null; selectedZone = null; counterOfferId = null; localNotes = Array(E.totalRounds(game)).fill(''); lastBotText = ''; tradeResult = null; tradeOpen = false; postAnswers = null; reflection = ''; navigate('game'); sound('event'); if (!tutorialSeen()) startTutorial(); else scheduleBot(); }
  function scenarioSelect() {
    const s = h('select', { id: 'scenario-select', 'aria-label': '選擇難度', onchange: e => { scenario = e.target.value; } }, Object.entries(E.SCENARIOS).filter(([key]) => key.startsWith('cards')).map(([key]) => h('option', { value: key }, key === 'cards' ? '一般' : '挑戰')));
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
    const modeButtons = [['single','單人'],['online','連線'],['local','同桌']].map(([id,name])=>h('button',{type:'button',class:'mode-card'+(chosenMode===id?' selected':''),'data-mode':id,'aria-pressed':chosenMode===id,disabled:busy,onclick:()=>{
      if(id==='single') { const go=()=>{detachRoom();mode='single';chosenMode='single';selfRole='civil';preAnswers=null;startGame();}; if(game||room)confirmReset(go);else go(); }
      else {chosenMode=id;lobbyError='';render(false);}
    }},name));
    const options=chosenMode&&chosenMode!=='single'&&h('section',{class:'mode-options','aria-label':'開始遊戲'},
      h('details',{class:'game-setup-options',open:setupExpanded,ontoggle:e=>{setupExpanded=e.currentTarget.open;}},h('summary',{},'設定'),chosenMode!=='local'&&[p('選國家'),rolePicker()],h('label',{for:'scenario-select'},'難度'),scenarioSelect()),
      chosenMode==='online'?roomEntry():h('div',{class:'setup-actions'},btn('開始',()=>{const go=()=>{detachRoom();mode=chosenMode;selfRole=setupRole;preAnswers=null;startGame();};if(game||room)confirmReset(go);else go();},'primary',busy)),
      p(chosenMode==='local'?'共用一台裝置，輪流操作。':'最多三人，各用自己的裝置。','small'));
    const resume=[(game||room)&&btn('繼續目前進度',()=>navigate(room?.status==='lobby'?'lobby':'game'),'secondary'),room&&btn('離桌',leaveRoom,'text',busy),credential&&!room&&[btn('重連房間 '+credential.code,restoreRoom,'secondary',busy),btn('忘記房間',()=>{N.remember(null);credential=null;render(false);},'text')]];
    const secondary=[btn('教學',startTutorial,'text',busy),btn('規則',()=>navigate('guide'),'text'),btn('課前測驗',()=>{const go=()=>{detachRoom();mode='local';game=null;quizType='pre';quizValues=[];navigate('quiz');};if(game||room)confirmReset(go);else go();},'text',busy)];
    return new window.ISLAND_UI.HomeView({h,board:window.ISLAND_BOARD,piece}).render({modeButtons,options,secondary,resume:h('div',{class:'setup-actions'},resume),error:lobbyError&&p(lobbyError,'room-error')});
  }
  function rolePicker() {
    return h('div', { class: 'role-picker', 'aria-label': '選擇角色' }, E.ROLES.map(r => h('button', { type: 'button', class: 'role-choice' + (setupRole === r.id ? ' selected' : ''), 'data-role': r.id, disabled: busy, 'aria-label':r.name + '，每輪'+E.RESOURCES[r.specialty]+'補給 +2', 'aria-pressed': setupRole === r.id, onclick: () => { setupRole = r.id; render(false); } }, roleLabels[r.id])));
  }
  function roomEntry() {
    const input = h('input', { class: 'room-input', id: 'room-code-input', 'aria-label': '房號', placeholder: '輸入房號', maxlength: 10, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, required: true });
    return h('div', { class: 'room-entry' }, h('div', { class: 'room-actions' }, btn('建立房間', () => enterRoom('create'), 'primary', busy)),
      h('form', { class: 'room-form', onsubmit: e => { e.preventDefault(); enterRoom('join', input.value.trim().toUpperCase()); } }, input, h('button', { type: 'submit', class: 'button secondary', disabled: busy }, '加入')),
      p('新房主選席；加入者自動入空席。', 'small'));
  }
  function detachRoom() { autoFlow.clear(); clearTimeout(autoFlowTimer); roundPreparationKey=null; drawChoiceOpen=false; diceThrow?.destroy(); diceThrowActive=false; rollNotice=null; allocationOwner=null; motion?.destroy(); sessionEpoch++; clearTimeout(pollTimer); clearTimeout(botTimer); room = null; credential = null; connected = false; busy = false; syncing = false; closeModal(); N.remember(null); tradeResult = null; draft = null; }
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
      if (isTerminalRoomError(e)) clearInvalidRoom();
    } finally { if (epoch === sessionEpoch) { busy = false; render(false); schedulePoll(); } }
  }
  function isTerminalRoomError(error) { return error.code==='RULES_CHANGED'||[401,403,404,410].includes(error.status); }
  function clearInvalidRoom() {
    autoFlow.clear();clearTimeout(autoFlowTimer);drawChoiceOpen=false;roundPreparationKey=null;
    diceThrow?.destroy();diceThrowActive=false;
    rollNotice=null; allocationOwner=null; motion?.destroy();
    sessionEpoch++; busy = false; syncing = false;
    room = null; game = null; credential = null; mode = 'local'; connected = false;
    tradeOpen = false; counterOfferId = null; selectedProject = null; selectedZone = null;
    closeModal(); clearTimeout(pollTimer); N.remember(null); if (view !== 'tutorial') view = 'home'; render(false);
  }
  function applyRoom(next, navigateRoom = false) {
    if(next.game?.version && E.VERSION && next.game.version!==E.VERSION) { lobbyError='遊戲規則已更新，請重新整理並建立新房間。';clearInvalidRoom();return; }
    if (room && next.code === room.code && next.revision < room.revision) return;
    const changed = !room || next.code !== room.code || next.revision !== room.revision;
    const wasLobby = !room || room.status === 'lobby';
    room = next; mode = 'online'; connected = true; selfRole = next.you;
    if (changed) {
      const previous = game, keepTrade = tradeOpen;
      if (room && !wasLobby) soundTransition(previous, next.game);
      game = next.game; actor = selfRole; selectedProject = null; selectedZone = null;
      if(drawChoiceOpen&&!game?.drawPending?.some(owns)) {drawChoiceOpen=false;if(!knowledgeOpen)closeModal();}
      const resolved = recordTradeResult(previous, game);
      if (!previous || previous.round !== game?.round || previous.phase !== game?.phase) { tradeResult = null; draft = newDraft(selfRole); counterOfferId = null; }
      else if (!draft || draft.from !== selfRole) draft = newDraft(selfRole);
      if (counterOfferId && counterOfferId !== game?.pending?.id) counterOfferId = null;
      tradeOpen = !!game && game.phase === 'playing' && keepTrade;
      if (!tradeOpen && !mobileMenuOpen && !rollNoticeOpen && !drawChoiceOpen && !knowledgeOpen) closeModal();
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
      if (!diceThrowActive && !rollNotice && (!document.body.classList.contains('modal-open')||game?.pending||game?.drawPending?.length||view==='tutorial') && botActor() && room.status === 'playing') await command({ type: 'botStep' }, '', true);
    } catch (e) {
      if (epoch !== sessionEpoch) return;
      connected = false;
      if (isTerminalRoomError(e)) { lobbyError = e.message; clearInvalidRoom(); }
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
  function canAct() { return !diceThrowActive && !game?.allocationPending?.length && !game?.drawPending?.length && !rollNotice && !busy && (mode !== 'online' || connected) && owns(E.currentActor(game)); }
  function botActor() {
    if (!game || game.phase !== 'playing' || game.allocationPending?.length || mode === 'local') return null;
    const pendingDraw=(game.drawPending||[]).find(id=>mode==='single'?id!==selfRole:room?.seats.find(s=>s.role===id)?.kind==='bot');
    const id = game.pending ? game.pending.to : pendingDraw || E.currentActor(game);
    if (!id) return null;
    return mode === 'single' ? (id === selfRole ? null : id) : room?.seats.find(s => s.role === id)?.kind === 'bot' ? id : null;
  }
  function closeModal() { mobileMenuOpen = false; rollNoticeOpen = false; drawChoiceOpen=false; knowledgeOpen=false; document.getElementById('modal-root').replaceChildren(); document.body.classList.remove('modal-open'); }
  function localAction(state,who,action) { return actions.local(state,who,action); }
  function onlineAction(action,revision) { return actions.online(action,revision); }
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
        if (isTerminalRoomError(e)) { lobbyError=e.message;clearInvalidRoom();notify(e.message);return false; }
        if (!automatic || e.status !== 409) notify(e.message);
        if (!e.status || e.status >= 500) connected = false;
        // Never replay an uncertain mutation. Fetch current state next.
        return false;
      } finally { if (epoch === sessionEpoch) { busy = false; render(false); schedulePoll(); } }
    }
    try {
      const who = mode === 'single' ? selfRole : actor;
      if (['prepareRound','roll','project','endTurn','offer'].includes(action.type) && E.currentActor(game) !== who) throw new Error('尚未輪到你。');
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
    if (diceThrowActive || rollNotice || game?.allocationPending?.length || (document.body.classList.contains('modal-open')&&!game?.pending&&!game?.drawPending?.length) || onboardingOpen || view === 'tutorial' || mode !== 'single' || !botActor()) return;
    const epoch = sessionEpoch;
    botTimer = setTimeout(() => {
      if (diceThrowActive || rollNotice || game?.allocationPending?.length || (document.body.classList.contains('modal-open')&&!game?.pending&&!game?.drawPending?.length) || onboardingOpen || view === 'tutorial' || epoch !== sessionEpoch || mode !== 'single') return;
      const who = botActor(); if (!who) return;
      const a = B.choose(game, who, { humanRoles: [selfRole] });
      if (a.type === 'wait') return;
      try {
        const action = ['offer','counter'].includes(a.type) ? { type:a.type,to:a.to,offerId:a.offerId,giveKey:a.give.key,giveQty:a.give.qty,wantKey:a.want.key,wantQty:a.want.qty } : a;
        const previous = game; game = localAction(game, who, action); soundTransition(previous, game); lastBotText = roleNames[who] + (a.type === 'project' ? '：' + projectNames[a.projectId] : a.type === 'offer' ? '提出交換' : a.type === 'accept' ? '接受交換' : a.type === 'decline' ? '保留資源' : '交棒');
        selectedProject = null; selectedZone = null;
        const resolved = recordTradeResult(previous, game);
        if (!game.pending) { counterOfferId = null; if (!resolved) { if (!mobileMenuOpen && !tradeOpen && !drawChoiceOpen && !knowledgeOpen) closeModal(); } }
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
    if(tradeResult && !game.pending) {
      const {offer:o,accepted}=tradeResult;
      return h('section',{class:'prop-trade trade-outcome','aria-live':'polite'},h('h3',{},accepted?'交換完成':'對方拒絕，資源未變'),p(o.giveQty+E.RESOURCES[o.giveKey]+' 換 '+o.wantQty+E.RESOURCES[o.wantKey]),p('返回地圖，選一張手牌或保留資源。'));
    }
    const pending=game.pending, countering=!!pending&&counterOfferId===pending.id;
    if(pending && !countering) {
      const o=pending, canRespond=owns(o.to)&&!busy&&(mode!=='online'||connected);
      return h('section',{class:'prop-trade pending-offer'},h('h3',{},roleNames[o.from]+(o.countered?'提出還價':'提出交換')),p(o.countered?'已使用一次還價，請接受或拒絕。':'可接受、拒絕，或提出一次還價。各國庫存與手牌不公開。','small'),
        h('div',{class:'exchange-trays'},h('div',{class:'exchange-tray'},h('strong',{},roleNames[o.from]+'交出'),token(o.giveKey,o.giveQty,'large-token')),piece('pact','exchange-seal'),h('div',{class:'exchange-tray'},h('strong',{},roleNames[o.to]+'交出'),token(o.wantKey,o.wantQty,'large-token'))),
        h('div',{class:'trade-actions'},canRespond?[btn('接受',()=>{actor=o.to;command({type:'accept',offerId:o.id},'交換完成');}),!o.countered&&btn('還價一次',()=>{actor=o.to;counterOfferId=o.id;draft={from:o.to,to:o.from,giveKey:o.wantKey,giveQty:o.wantQty,wantKey:o.giveKey,wantQty:o.giveQty};render(false);},'secondary'),btn('拒絕',()=>{actor=o.to;command({type:'decline',offerId:o.id},'未交換資源');},'secondary')]:p('等待'+roleNames[o.to]+'回應')));
    }
    if(!draft || draft.from!==actor) draft=newDraft();
    const own=game.holdings[E.ROLES.findIndex(r=>r.id===actor)];
    const fields=giving=>{
      const key=giving?'give':'want';
      return h('div',{class:'exchange-tray'},h('strong',{},giving?'我交出':'我想要'),
        h('div',{class:'resource-choices'},Object.keys(E.RESOURCES).map(k=>h('button',{id:key+'-'+k,type:'button',class:'resource-choice'+(draft[key+'Key']===k?' selected':''),'aria-pressed':draft[key+'Key']===k,onclick:()=>updateTrade({[key+'Key']:k},key+'-'+k)},piece(resourceProps[k]),h('small',{},E.RESOURCES[k])))),
        h('div',{class:'token-counter'},btn('−',()=>updateTrade({[key+'Qty']:draft[key+'Qty']-1}), 'counter-minus',draft[key+'Qty']<=1),token(draft[key+'Key'],draft[key+'Qty'],'large-token'),btn('+',()=>updateTrade({[key+'Qty']:draft[key+'Qty']+1}),'counter-plus',draft[key+'Qty']>=4)),p(giving?'你持有 '+own[draft.giveKey]+' '+E.RESOURCES[draft.giveKey]:'對方庫存不公開','small trade-note'));
    };
    const invalid=draftReason();
    return h('section',{class:'prop-trade'},h('h3',{},countering?'提出一次還價':'提出交換'),p(countering?'這是同一筆協商；不消耗你自己回合的提案機會。':'每回合一次提案，對方可還價一次。','small'),
      countering?p('與'+roleNames[draft.to]+'協商'):h('div',{class:'partner-choices'},E.ROLES.filter(r=>r.id!==actor).map(r=>h('button',{type:'button',class:'partner-choice'+(draft.to===r.id?' selected':''),'aria-pressed':draft.to===r.id,onclick:()=>updateTrade({to:r.id})},r.name))),
      h('div',{class:'exchange-trays'},fields(true),piece('pact','exchange-seal'),fields(false)),invalid&&p(invalid,'trade-feedback'),
      h('div',{class:'trade-actions'},btn(countering?'送出還價':'送出提案',()=>command({type:countering?'counter':'offer',offerId:countering?pending.id:undefined,to:draft.to,giveKey:draft.giveKey,giveQty:draft.giveQty,wantKey:draft.wantKey,wantQty:draft.wantQty},'等待對方回應'),'primary',!!invalid||busy||(mode!=='local'&&actor!==selfRole)||(mode==='online'&&!connected)),countering&&btn('取消還價',()=>{counterOfferId=null;render(false);},'secondary')));
  }

  function cardReason(id) {
    const who = E.currentActor(game);
    if (busy || (mode === 'online' && !connected)) return '正在同步';
    if (who && !owns(who)) return '等待對方';
    return who ? E.projectReason(game, who, id) : '三位角色已完成，即將自動結算';
  }
  function showCardKnowledge(project, {onReturn, closeLabel='返回手牌', inOnboarding=false} = {}) {
    const id=typeof project==='string'?project:project?.id;
    const entry=window.ISLAND_KNOWLEDGE?.cards?.[id];
    if(!entry) { notify('這張卡的小知識尚未載入，請稍後再試。'); return; }
    cardDrag?.cancel();
    const hasPreviousModal=!!document.getElementById('modal-root').firstChild;
    const epoch=sessionEpoch, previousFocus=hasPreviousModal?focusBeforeModal:document.activeElement, previousFocusId=hasPreviousModal?focusBeforeModalId:document.activeElement?.id, knowledgeFocusId=document.activeElement?.id;
    const dismiss=()=>{
      if(epoch!==sessionEpoch||(inOnboarding?!onboardingOpen:view!=='game'||game?.phase!=='playing'))return;
      if(!inOnboarding&&rollNotice)showRollReceipt();else onReturn?.();
      if(document.getElementById('modal-root').firstChild) {
        focusBeforeModal=previousFocus;focusBeforeModalId=previousFocusId;
        if((inOnboarding||!rollNotice)&&knowledgeFocusId)document.getElementById(knowledgeFocusId)?.focus({preventScroll:true});
      }
    };
    openModal(entry.title,h('article',{class:'v8-card-knowledge-panel'},
      entry.body.map(text=>p(text)),
      entry.gameNote&&h('section',{class:'v8-knowledge-game-note'},h('h3',{},'遊戲中的簡化'),p(entry.gameNote)),
      entry.question&&h('section',{class:'v8-knowledge-question'},h('h3',{},'想一想'),p(entry.question)),
      h('section',{class:'v8-knowledge-sources'},h('h3',{},'資料來源'),h('ul',{},entry.sources.map(source=>h('li',{},link(source.label,source.url)))))
    ),null,null,dismiss,closeLabel);
    knowledgeOpen=true;
    autoFlow.update(autoCandidate()?.key,{blocked:true});
    scheduleAutoFlow();
  }
  function selectCard(id, moveFocus, {silent=false} = {}) {
    const pr=E.projects(game).find(p=>p.id===id), reason=cardReason(id);
    if(!silent)sound('card');
    const detail = window.ISLAND_UI ? new window.ISLAND_UI.CardView({h,costTokens,piece}).detail(pr,{holdings:game.holdings[E.ROLES.findIndex(r=>r.id===(mode==='local'?(E.currentActor(game)||actor):selfRole))],targets:turns.targets(pr),reason,onKnowledge:cardId=>showCardKnowledge(cardId,{onReturn:()=>selectCard(id,moveFocus,{silent:true}),closeLabel:'返回卡牌詳情'})}) : h('div',{},p(pr.effect),p('可放：'+turns.targets(pr).map(z=>z.country+' '+z.name).join('、')));
    openModal(pr.name,[detail],reason?null:'選擇地圖位置',()=>{
      selectedProject=id;selectedZone=null;render(false);
      if(moveFocus) document.querySelector('.map-slot.legal')?.focus({preventScroll:true});
    });
  }
  function chooseZone(id) {
    if (!selectedProject) {
      const zone=E.ZONES.find(z=>z.id===id), owner=E.ROLES[E.ZONE_OWNERS[id]], building=game.buildings?.find(b=>b.zone===id);
      openModal(zone.name,[game.competitive && p(owner.name+' · 特產：'+E.RESOURCES[owner.specialty]),p('可放置的道具'),h('div',{class:'zone-kits'},[...zone.allowedProjectIds,...(game.competitive?['build']:[])].map(key=>h('span',{},piece(projectProps[key]),projectNames[key]))),game.competitive && p(building ? roleNames[building.actor]+'已建設；在此執行適用行動可折抵資源，每輪一次。此處不能重複建設。' : '建設空位：建設後在此執行適用行動可獲一次折扣，不再生產額外資源。'),game.cardMode && E.zoneEffects(game,id).map(effect=>p(effect.label+' · 至第 '+(effect.untilRound+1)+' 輪 · '+effect.remedy,'v7-event-severity')),game.competitive && p('先成交再完成有效跨國行動，協作獎勵每國每輪最多 +1。')]); return;
    }
    const invalid = E.placementReason(game,E.currentActor(game),selectedProject,id,game.round);
    if(invalid){notify(invalid);return;}
    selectedZone = id; sound('select'); render(false);
    if (selectedProject) {
      const reason = E.placementReason(game, E.currentActor(game), selectedProject, id, game.round);
      if (reason) notify(reason);
      else {
        const confirmation = document.getElementById('confirm-placement');
        confirmation?.focus({ preventScroll: true });
        // The fixed placement panel must not scroll or resize the board.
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
        game.cardMode && game.prepared && !game.rolled && canAct() && h('div',{class:'v4-dice-overlay'},h('div',{class:'v4-dice-prompt'},h('span',{class:'v4-dice-symbol','aria-hidden':true},'⚄'),h('strong',{},'第 '+(game.round+1)+' 輪'),p(game.prepared?'固定補給與補牌已完成':'每國固定特產 +2，補 1 張牌'),p(game.prepared?'本輪：'+E.EVENTS[game.event].name+'；骰子只決定強度。':'正在準備本輪危機。','small'),btn('擲骰決定危機強度',launchDice))), h('span', { class: 'map-hint', role: 'status' }, hint), h('div', { class: 'map-slots' }, E.ZONES.map(z => {
          const allowed = canAct() && !!selectedProject && !E.placementReason(game, E.currentActor(game), selectedProject, z.id, game.round);
          const placed = game.placements.filter(x => x.zone === z.id);
          const zoneEffects=game.cardMode?E.zoneEffects(game,z.id):[];
          return h('button', { type: 'button', class: 'map-slot' + (allowed ? ' legal' : selectedProject ? ' blocked' : '') + (selectedZone === z.id ? ' selected' : '') + (placed.length ? ' occupied' : ''), 'data-zone': z.id, 'data-role': E.ROLES[E.ZONE_OWNERS[z.id]].id, 'aria-pressed': selectedZone === z.id, 'aria-label': z.name + (selectedProject ? (allowed ? '，可放置' : '，不可放置') : '，查看區域') + (placed.length ? '，已有 ' + placed.length + ' 個道具' : ''), title: z.name, onclick: () => chooseZone(z.id), ondragover: e => { if (selectedProject && !E.placementReason(game, E.currentActor(game), selectedProject, z.id, game.round)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } }, ondrop: e => { e.preventDefault(); if (selectedProject && e.dataTransfer.getData('text/plain') === selectedProject) chooseZone(z.id); } },
            piece(zoneProps[z.id], 'site-piece'), h('span', { class: 'slot-name' }, zoneNames[z.id]), zoneEffects.length&&h('span',{class:'v7-zone-status','aria-label':zoneEffects.map(effect=>effect.label+'；'+effect.remedy).join('。')},zoneEffects.some(effect=>effect.label.includes('停電'))?'停電':'優惠暫停'), allowed && h('span',{class:'slot-capability'},projectNames[selectedProject]), allowed && h('span', { class: 'landing-mark', 'aria-hidden': true }, selectedZone === z.id ? '✓' : '+'),
            placed.length ? h('span', { class: 'slot-pieces', 'aria-hidden': true }, placed.map(x => h('span', { class: 'placed-piece ' + (x.round === game.round + 1 ? 'current' : 'past'), 'data-role': x.actor, title: '第 ' + x.round + ' 輪 · ' + role(x.actor).name + ' · ' + E.projects(game).find(q => q.id === x.project).name }, piece(projectProps[x.project]), h('small', {}, x.round)))) : null);
        }))));
  }
  function clearSelection() {
    const id = selectedProject;
    selectedProject = null; selectedZone = null; render(false);
    const card = id && (document.querySelector('.v5-card[data-project="'+id+'"]') || document.getElementById('play-card-' + id));
    if (card && !card.disabled) card.focus({ preventScroll: true });
    else main.focus({ preventScroll: true });
  }
  function placementEffect(pr,zone,who) { return turns.placementEffect(game,pr,zone,who); }
  function placementDetail() {
    const zone = E.ZONES.find(x => x.id === selectedZone), pr = E.projects(game).find(x => x.id === selectedProject);
    if (!pr) return null;
    const who = E.currentActor(game), expectedRound = game.round;
    const reason = mode === 'online' && !connected ? '連線中斷，請從選單重新連線' : !canAct() ? '請等候目前操作完成' : zone ? E.placementReason(game, who, pr.id, zone.id, expectedRound) : '';
    const confirmation = zone && !reason ? btn(game.cardMode ? '出牌並結束回合' : '確認放置', () => {
      if (selectedProject !== pr.id || selectedZone !== zone.id) { notify('選擇已變更，請重新確認'); return; }
      actor = who; command({ type:'project', projectId:pr.id, zoneId:zone.id, round:expectedRound }, projectNames[pr.id] + '完成');
    }) : null;
    if (confirmation) confirmation.id = 'confirm-placement';
    return h('section', { class: 'placement-preview v6-placement-panel ' + (zone ? 'placement-sheet' : 'placement-hint'), 'aria-label': '放置資訊' },
      h('div', { class: 'placement-content' },
        h('div', { class: 'selected-kit' }, piece(projectProps[pr.id]), h('strong', {}, projectNames[pr.id]), costTokens(game.cardMode && zone ? E.projectCost(game,who,pr.id,zone.id) : pr.cost)),
        p(game.competitive ? placementEffect(pr,zone,who) : pr.effect + '；可選位置效果相同。', 'card-detail-effect'), p(zone ? '放在' + zone.name + (game.competitive ? '（' + E.ROLES[E.ZONE_OWNERS[zone.id]].name + (pr.id === 'build' ? '，提供行動折扣' : '') + '）' : '') : '亮起的是這張牌能使用的設施。' , 'place-target'),
        h('div', { class: 'compact-targets', 'aria-label': '選擇放置區域' }, E.ZONES.filter(z => !E.placementReason(game, who, pr.id, z.id, expectedRound)).map(z => {
          const b = btn((game.competitive?E.ROLES[E.ZONE_OWNERS[z.id]].name+' · ':'')+zoneNames[z.id], () => chooseZone(z.id), 'secondary', busy);
          b.setAttribute('aria-label', z.name + '，選擇此處');
          b.setAttribute('aria-pressed', String(z.id === selectedZone)); return b;
        })), reason && p(reason, 'error')),
      h('div', { class: 'placement-actions' }, confirmation || btn(busy ? '正在處理' : zone && reason ? '暫不可放置' : '先選位置', () => {}, 'primary', true), btn('取消', clearSelection, 'secondary', busy)));
  }

  function showLegend() { openModal('玩法與圖例', rulesNodes()); }
  function roundContent() {
    if (!game.competitive) return C.rounds[game.round];
    if (!game.prepared || !Number.isInteger(game.event)) return {title:'準備本輪',story:'每國先取得固定特產補給 +2 與一張新牌，再公開危機。',fact:'所有事件、骰面與數值均是虛構教學規則。',sourceIds:[],question:'本輪交換條件如何讓雙方受益？'};
    const event=E.EVENTS[game.event], base=C.rounds[event.topic] || C.rounds[0];
    return {...base,title:event.name,story:event.story||C.v3Events?.[game.event]?.story||base.story,fact:base.fact+' 骰子只決定危機強度，並非現實事件發生機率。'};
  }

  function activeEffectNotes() {
    if(!game?.cardMode)return [];
    return E.ZONES.flatMap(zone=>E.zoneEffects(game,zone.id).map(effect=>p(zone.name+'：'+effect.label+'。持續至第 '+(effect.untilRound+1)+' 輪結束；'+effect.remedy+'。','v7-event-severity')));
  }
  function showEvent() {
    sound('card');
    const round = roundContent();
    openModal(round.title, [p(round.story), ...activeEffectNotes(), p(round.fact), h('div', { class: 'sources-strip' }, round.sourceIds.map(id => { const source = C.sources.find(x => x.id === id); return source && link(source.org, source.url); }))], null, null);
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
    if(game.drawPending?.length) {
      const ownPending=game.drawPending.some(owns);
      return h('div',{class:'play-actionbar','aria-label':'手牌整理'},ownPending?btn('整理手牌',showDrawChoice,'primary',busy):p('等待其他國家整理手牌。'));
    }
    const current = E.currentActor(game), i = E.ROLES.findIndex(r => r.id === current);
    const needsTrade = !!game.pending || (current && canAct() && !game.acted[i] && E.projects(game).every(pr => cardReason(pr.id)));
    const exchange = btn(game.pending ? (owns(game.pending.to) ? '回應提案' : '查看提案') : '交換資源', openTrade, needsTrade ? 'primary' : 'secondary', !current || (!game.pending && (!canAct() || (game.competitive && !game.rolled) || (game.cardMode && game.tradeAttempts[i]>=1))));
    exchange.id = 'mobile-exchange';
    const next = current ? btn(game.cardMode ? '略過回合' : '結束回合', finishTurn, game.acted[i] ? 'primary' : 'secondary', !!game.pending || !canAct() || (game.competitive && !game.rolled)) : btn('結算本輪', openSettlement, 'primary', busy || (mode === 'online' && !connected));
    next.id = 'mobile-end-turn';
    return h('div', { class: 'play-actionbar', inert:!!selectedProject, 'aria-label': '回合操作' }, exchange, next);
  }
  function playHeader(owner) {
    const current = E.currentActor(game);
    const status = mode === 'online' && !connected ? '連線中斷' : busy ? '同步中' : game.pending ? (owns(game.pending.to) ? '收到提案' : '等待回應') : !current ? '本輪完成' : owns(current) ? (mode === 'local' ? roleNames[current] : '輪到你') : mode === 'single' ? '電腦回合' : '對方回合';
    const statusLabel = game.pending ? '等待' + roleNames[game.pending.to] + '回應交換提案' : current ? roleNames[current] + '的回合，' + status : status;
    return h('header', { class: 'play-topbar' }, h('span', { class: 'play-round', 'aria-label':'第' + (game.round + 1) + '輪，共' + E.totalRounds(game) + '輪' }, (game.round + 1) + ' / ' + E.totalRounds(game)), h('strong', { class: 'play-turn', role: 'status', 'aria-label':statusLabel }, status),
      game.competitive && h('button',{id:'roll-dice',type:'button',class:'v3-dice',disabled:!game.rolled && !canAct(),onclick:()=>game.rolled?showDiceHelp():game.cardMode&&!game.prepared?command({type:'prepareRound',round:game.round}):launchDice(), 'aria-label':game.rolled?'本輪骰子 '+game.dice+'，查看危機強度':'擲骰決定危機強度'},game.rolled ? [h('span',{class:'v3-die-face','data-face':game.dice,'aria-hidden':true},Array.from({length:9},(_,i)=>h('span',{'data-pip':i+1}))),h('span',{},String(game.dice))] : game.cardMode&&!game.prepared?'領取補給':'擲骰'),
      h('button', { id: 'mobile-more', type: 'button', class: 'play-menu', 'aria-label': '遊戲選單', onclick: showMobileMenu }, '選單'));
  }

  function showPlayers() {
    openModal('各國狀態', h('div', { class: 'mobile-player-details' }, E.ROLES.map((r, i) => h('section', {}, h('h3', {}, playerLabel(r.id)), p((game.competitive ? '繁榮 '+game.scores[i]+' 分 · ' : '') + roleLabels[r.id] + (game.turnsDone[i] ? ' · 已交棒' : E.currentActor(game) === r.id ? ' · 本回合' : ' · 等候中')), (mode==='local' ? r.id === (E.currentActor(game)||actor) : r.id===selfRole) ? inventory(r.id) : p('資源與手牌不公開','small')))));
  }
  function playEvent() {
    const losses=E.shock(game), title=game.competitive?(Number.isInteger(game.event)?E.EVENTS[game.event].name:'準備本輪危機'):['航運延誤','通訊中斷','協作考驗'][game.round];
    const severity=game.competitive?(game.rolled?['輕微','一般','嚴重'][game.severity]:'待擲骰') : '';
    return h('button',{type:'button',class:'play-event',onclick:showMobileStatus,'aria-label':title+' '+severity+'，'+E.METRICS.map((name,i)=>name+game.metrics[i]+(game.rolled?'，結算減'+losses[i]:'')).join('；')+'，查看詳情'},
      h('span',{class:'play-event-name'},h('strong',{},title),h('small',{class:'v7-event-severity'},severity)),
      h('span',{class:'play-services service-meters'},E.METRICS.map((name,i)=>h('span',{class:'service-meter service-meter-'+i+(game.metrics[i]<=2?' is-low':''),'aria-label':name+game.metrics[i]+' / 6'},h('span',{class:'service-meter-heading'},h('span',{},name),h('strong',{},game.metrics[i],h('small',{},'/6'))),h('progress',{class:'service-health',max:6,value:game.metrics[i],'aria-label':name}),h('small',{class:'service-forecast'},game.competitive&&!game.rolled?'強度待定':'輪末 −'+losses[i])))),
      h('span',{class:'play-goal'},game.competitive?'結算不能歸零':'三輪後皆≥2'),(game.currentProtection||game.nextProtection)&&h('small',{class:'play-protection'},game.currentProtection?'本輪保護':'下輪保護'),h('span',{class:'play-event-detail','aria-hidden':true},'事件'));
  }

  function showMobileStatus() {
    const round = roundContent(), losses = E.shock(game);
    openModal('本輪事件與狀態', [h('div', { class: 'mobile-status-details' }, E.METRICS.map((name, i) => p(name + ' ' + game.metrics[i] + ' / 6，結算 −' + losses[i]))), p(game.competitive ? '任一服務結算歸零，三國共同失敗。六輪後皆 ≥2，才比較各國繁榮；最高者勝出，可並列。' : '共同目標：三輪後三項服務都 ≥2。'), (game.currentProtection || game.nextProtection) && p(game.currentProtection ? '本輪協定保護生效。' : '協定下一輪生效。'), h('h3', {}, round.title), p(round.story), ...activeEffectNotes(), p(round.fact), h('div', { class: 'sources-strip' }, round.sourceIds.map(id => { const source = C.sources.find(x => x.id === id); return source && link(source.org, source.url); }))]);
  }
  function showMobileMenu() {
    const go = fn => () => { closeModal(); fn(); };
    openModal('遊戲選單', [p(mode === 'local' ? '同桌模式' : playerLabel(selfRole) + ' · ' + (mode === 'single' ? '單人' : '房號 ' + room?.code)), mode === 'online' && [connectionBadge(), !connected && btn('重新連線', go(syncRoom), 'secondary', syncing)], h('div', { class: 'mobile-menu-grid' }, btn('音效設定', () => { closeModal(); window.ISLAND_CONTROLS?.openSound(document.getElementById('mobile-more')); }, 'secondary'), btn('全螢幕', () => { closeModal(); window.ISLAND_CONTROLS?.toggleFullscreen(); }, 'secondary'), btn('圖例與玩法', showLegend, 'secondary'), btn('操作教學', go(startTutorial), 'secondary', busy), btn('協商紀錄', showLog, 'secondary'), btn('切換模式', go(() => navigate('home')), 'secondary'), mode === 'online' && btn('離桌', leaveRoom, 'text', busy)), p('v7.0.0 · 固定補給、危機骰子、還價與自動結算。', 'small')]);
    mobileMenuOpen = true;
  }
  function playInventory(owner) {
    const holdings = game.holdings[E.ROLES.findIndex(r => r.id === owner)];
    return h('button', { id:'play-inventory', type:'button', class:'play-inventory', 'aria-label': (mode === 'local' ? roleNames[owner] : '你的') + '資源，' + costLabel(holdings) + '，查看各國公開狀態', onclick:showPlayers },
      h('strong', {}, mode === 'local' ? roleNames[owner] + '資源' : '你的資源'),
      h('span', {class:'play-stash'}, Object.entries(E.RESOURCES).map(([key,name]) => h('span', {class:'play-resource', 'data-resource':resourceColors[key]}, h('small', {}, name.slice(0,1)), h('span', {class:'resource-chip'}, piece(resourceProps[key]), h('strong', {}, holdings[key]))))));
  }
  cardDrag = window.ISLAND_CARD_DRAG ? new window.ISLAND_CARD_DRAG.CardDragController({document,scope:main,
    canDrag:id=> view!=='game'||!canAct()||onboardingOpen||document.body.classList.contains('modal-open')?'目前不能出牌':cardReason(id),
    legalZones:id=> !game?[]:E.ZONES.filter(z=>!E.placementReason(game,E.currentActor(game),id,z.id,game.round)).map(z=>z.id),
    onDrop:(id,zone)=>{selectedProject=id;selectedZone=zone;sound('select');render(false);document.getElementById('confirm-placement')?.focus({preventScroll:true});},
    onReject:notify
  }) : null;
  function playHand() {
    const current=E.currentActor(game), owner=mode==='local'?(current||actor):selfRole, i=E.ROLES.findIndex(r=>r.id===owner);
    const cards=game.cardMode ? (game.hands?.[i]||[]) : E.projects(game).map(p=>p.id);
    const heading=game.drawPending?.includes(owner)?'請先整理手牌':game.pending?(owns(game.pending.to)?'收到交換提案':'等待交換回應'):!current?'本輪完成':current!==owner?'等待'+roleNames[current]:!game.prepared?'準備本輪補牌':!game.rolled?'補牌完成，等待危機強度':'你的手牌';
    return new window.ISLAND_UI.HandView({h,token,costTokens,btn,piece}).render({cards,projects:E.projects(game),holdings:game.holdings[i],heading,deckCount:game.deckCount??game.deck?.length??0,busy,onSelect:id=>selectCard(id,true),onKnowledge:showCardKnowledge,reason:cardReason,targets:pr=>turns.targets(pr)});
  }
  function allocationView() {
    const pending=game.allocationPending||[], owner=mode==='local'?pending[0]:selfRole;
    if (!pending.includes(owner)) return h('section',{class:'allocation-screen'},h('h1',{},'配給已確認'),p('等待其他國家完成起始資源分配。'),btn('選單',showMobileMenu,'secondary'));
    if(allocationOwner!==owner) { allocationOwner=owner; allocationDraft.reset(); }
    const stock=allocationDraft.resources, who=role(owner), total=allocationDraft.total;
    const adjust=(key,delta)=>{ if(allocationDraft.adjust(key,delta)) {sound('resource');render(false);} };
    return h('section',{class:'allocation-screen','aria-labelledby':'allocation-title'},
      h('div',{class:'allocation-heading'},h('h1',{id:'allocation-title'},'安排起始資源'),p(who.name+'：共 9 點，每種至少 1 點。'),p('之後每輪仍會獲得'+E.RESOURCES[who.specialty]+'特產 +2。','small')),
      h('div',{class:'allocation-presets'},btn('均衡 3／3／3',()=>{allocationDraft.reset();render(false);},'secondary',busy),btn('特產優先',()=>{allocationDraft.reset({m:2,t:2,b:2,[who.specialty]:5});render(false);},'secondary',busy)),
      h('div',{class:'allocation-grid'},Object.keys(E.RESOURCES).map(key=>h('div',{class:'allocation-row','data-resource':key},piece(resourceProps[key]),h('strong',{},E.RESOURCES[key]),h('div',{class:'allocation-counter'},h('button',{type:'button','aria-label':'減少'+E.RESOURCES[key],disabled:busy||stock[key]<=1,onclick:()=>adjust(key,-1)},'−'),h('output',{'aria-label':E.RESOURCES[key]+'點數'},stock[key]),h('button',{type:'button','aria-label':'增加'+E.RESOURCES[key],disabled:busy||total>=9,onclick:()=>adjust(key,1)},'+'))))),
      p(total===9?'已分配 9／9 點':'還有 '+(9-total)+' 點可分配','allocation-summary'),p('先減少一項，再把點數加到另一項。','allocation-help small'),
      p('起手牌：'+(game.hands[E.ROLES.findIndex(r=>r.id===owner)]||[]).map(id=>projectNames[id]).join('、'),'allocation-hand'),
      h('div',{class:'allocation-actions'},btn('確認配給，開始',()=>{actor=owner;command({type:'allocate',resources:allocationDraft.toJSON()});},'primary',busy||total!==9),btn('返回首頁',()=>navigate('home'),'secondary',busy)));
  }
  async function launchDice() {
    if(!game || game.rolled || (game.cardMode&&(!game.prepared||game.drawPending?.length)) || !canAct() || onboardingOpen)return;
    if(!diceThrow){await command({type:'roll'});return;}
    dicePromptKey=sessionEpoch+':'+game.round;
    const epoch=sessionEpoch;diceThrowActive=true;
    try {
      await diceThrow.start({round:game.round+1,eventName:E.EVENTS[game.event]?.name,severityOptions:[0,1,2].map(level=>({faces:['1–2','3–4','5–6'][level],label:['輕微','一般','嚴重'][level],effect:E.eventLosses(game,level).map((n,i)=>n?E.METRICS[i]+' −'+n:'').filter(Boolean).join('、')})),onThrow:async()=>{
        if(epoch!==sessionEpoch||game.rolled)throw new Error('回合已變更，請確認目前狀態');
        const ok=await command({type:'roll'});
        if(!ok||epoch!==sessionEpoch)throw new Error('尚未完成擲骰，請確認連線後再試');
        return game.dice;
      }});
    } catch(error){notify(error.message);}
    finally {if(epoch===sessionEpoch){diceThrowActive=false;render(false);scheduleBot();}}
  }
  function showDiceHelp() {
    const descriptions=[0,1,2].map(level=>p(['1／2：輕微','3／4：一般','5／6：嚴重'][level]+(game.prepared?' · '+E.eventLosses(game,level).map((n,i)=>n?E.METRICS[i]+' −'+n:'').filter(Boolean).join('、'):'')));
    openModal('骰子決定什麼？',[p(turns.diceExplanation(game)),h('div',{class:'dice-help-grid'},descriptions),p('固定特產 +2 與每輪補一張牌，都在擲骰前完成。骰點不對應設施，也不改變補給。'),p('公開的損失等三國都完成後才結算；現在可以交易、出牌與減災。')]);
  }

  function showRollReceipt() {
    if(!rollNotice) return;
    const receipt=rollNotice;
    const dismiss=()=>{rollNotice=null;rollNoticeOpen=false;render(false);scheduleBot();};
    openModal('第 '+(receipt.round+1)+' 輪 · '+receipt.event,[h('section',{class:'roll-receipt'},h('h3',{},'骰出 '+receipt.face+' 點：'+['輕微','一般','嚴重'][receipt.severity]),p('固定補給與補牌已完成。這一擲只決定危機強度。'),h('h3',{},'輪末預計損失'),...activeEffectNotes(),p(E.METRICS.map((name,i)=>name+' −'+receipt.losses[i]).join('、')),p('先協商，再出一張牌；全員完成會自動結算。','small'))],null,null,dismiss,'開始應對');
    rollNoticeOpen=true;
  }
  function showDrawChoice() {
    if(view!=='game'||!game?.drawPending?.length||busy||onboardingOpen||drawChoiceOpen||document.body.classList.contains('modal-open'))return;
    const owner=mode==='local'?game.drawPending[0]:selfRole;
    if(!game.drawPending.includes(owner))return;
    const i=E.ROLES.findIndex(r=>r.id===owner), id=game.drawChoices[i], project=E.projects(game).find(p=>p.id===id), expectedRound=game.round;
    if(!project)return;
    const resolve=async replaceIndex=>{actor=owner;const ok=await command({type:'resolveDraw',replaceIndex,round:expectedRound});if(ok){drawChoiceOpen=false;closeModal();render(false);scheduleBot();}};
    const cardView=new window.ISLAND_UI.CardView({h,costTokens,piece});
    const onKnowledge=id=>showCardKnowledge(id,{onReturn:()=>{drawChoiceOpen=false;showDrawChoice();},closeLabel:'返回換牌選擇'});
    openModal('手牌已滿：保留哪 5 張？',h('section',{class:'v7-hand-choice'},p(playerLabel(owner)+'抽到新牌；可替換一張舊牌，或保留原本手牌。'),cardView.render(project,{detail:true,onKnowledge,knowledgeId:'draw-new-card-knowledge'}),h('div',{class:'v7-hand-choice-cards'},game.hands[i].map((old,index)=>h('div',{},cardView.render(E.projects(game).find(p=>p.id===old),{detail:true,index,onKnowledge,knowledgeId:'draw-old-card-'+index+'-knowledge'}),btn('換掉：'+projectNames[old],()=>resolve(index),'secondary',busy)))),h('div',{class:'v7-hand-choice-actions'},btn('保留原本 5 張',()=>resolve(null),'primary',busy))),null,null,()=>{drawChoiceOpen=false;},'稍後決定');
    drawChoiceOpen=true;
  }
  function autoCandidate() {
    if(view!=='game'||!game?.cardMode||game.phase!=='playing'||!game.rolled||game.allocationPending?.length||game.drawPending?.length||game.pending)return null;
    const current=E.currentActor(game);
    if(!current) {
      if(mode==='online'&&room?.hostRole!==selfRole)return null;
      return {key:sessionEpoch+':'+game.round+':settle',type:'settle',label:'全員已完成，本輪將自動結算',round:game.round};
    }
    if(!owns(current))return null;
    const reason=E.autoSkipReason(game,current);
    return reason?{key:sessionEpoch+':'+game.round+':'+current+':skip',type:'endTurn',label:roleNames[current]+'：'+reason+'，將自動交棒',actor:current,round:game.round}:null;
  }
  function autoBlocked() { return busy||onboardingOpen||diceThrowActive||!!rollNotice||!!selectedProject||tradeOpen||document.hidden||document.body.classList.contains('modal-open')||(mode==='online'&&!connected); }
  function autoFlowView() {
    const candidate=autoCandidate();
    autoFlow.update(candidate?.key,{blocked:autoBlocked()});
    if(!candidate)return null;
    const state=autoFlow.snapshot();
    return h('div',{class:'v7-auto-flow',id:'auto-round-flow'},h('span',{role:'status','aria-live':'polite',id:'auto-round-status'},candidate.label+' · '+(state.paused?'已暫停':state.seconds+' 秒')),btn(state.paused?'繼續自動推進':'暫停',()=>{autoFlow.toggle();render(false);},'secondary'));
  }
  function scheduleAutoFlow() {
    clearTimeout(autoFlowTimer);
    if(view!=='game'||!game||game.phase!=='playing') {autoFlow.clear();return;}
    const epoch=sessionEpoch;
    autoFlowTimer=setTimeout(()=>{
      if(epoch!==sessionEpoch)return;
      const candidate=autoCandidate(), blocked=autoBlocked();
      const state=autoFlow.update(candidate?.key,{blocked});
      const label=document.getElementById('auto-round-status');
      if(label&&candidate&&state)label.textContent=candidate.label+' · '+(state.paused?'已暫停':state.seconds+' 秒');
      if(candidate&&state?.ready&&!blocked&&autoFlow.consume()) {
        if(candidate.actor)actor=candidate.actor;
        if(candidate.type==='settle')notify(E.METRICS.map((name,i)=>name+' '+game.metrics[i]+' → '+Math.max(0,game.metrics[i]-E.shock(game)[i])).join(' · '));
        command({type:candidate.type,round:candidate.round},'',true).then(ok=>{if(epoch!==sessionEpoch)return;if(!ok)autoFlow.clear();scheduleAutoFlow();});
      } else scheduleAutoFlow();
    },250);
  }

  function gameView() {
    if(game.allocationPending?.length) return allocationView();
    const current = E.currentActor(game), owner = mode === 'local' ? current || actor : selfRole;
    return h('div', {class:'game-surface' + (game.competitive ? ' v3-surface v5-surface' : '')}, h('h1', {class:'sr-only'}, '島嶼韌性'),
      playHeader(owner),
      game.competitive && h('div',{class:'v3-statusband'},h('div',{class:'v3-scoreboard','aria-label':'各國繁榮'},E.ROLES.map((r,i)=>h('div',{class:'v3-country' + (E.currentActor(game) === r.id ? ' is-current' : ''),'data-role':r.id,'aria-label':playerLabel(r.id)+'，繁榮 '+game.scores[i]+' 分'},r.name,h('strong',{},game.scores[i]),h('small',{},'分')))),playEvent()),
      h('div', {class:'play-workspace'}, h('section', {class:'play-board-area'}, !game.competitive && playEvent(), autoFlowView(), worldBoard()),
        h('aside', {class:'play-command', 'aria-label':'卡牌與操作'}, playInventory(owner), h('div', {class:'play-command-body',inert:!!selectedProject}, playHand()), turnControls(), selectedProject && placementDetail())));
  }

  function openModal(title, nodes, confirmText, onConfirm, onDismiss, closeLabel='返回地圖') {
    mobileMenuOpen = false;knowledgeOpen=false;
    const root = document.getElementById('modal-root');
    if (!root.firstChild && document.activeElement !== document.body) { focusBeforeModal = document.activeElement; focusBeforeModalId = focusBeforeModal?.id; }
    const close = () => { mobileMenuOpen = false; knowledgeOpen=false; root.replaceChildren(); document.body.classList.remove('modal-open'); if (onDismiss) onDismiss(); scheduleAutoFlow(); scheduleBot(); if(root.firstChild)return; const returnTo = (focusBeforeModalId && document.getElementById(focusBeforeModalId)) || focusBeforeModal; if (returnTo?.isConnected) returnTo.focus({ preventScroll: true }); else main.focus({ preventScroll: true }); };
    const dialog = h('div', { class: 'modal' + (nodes?.classList?.contains('prop-trade') ? ' trade-sheet' : ''), role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'modal-title', tabindex: -1 }, h('h2', { id: 'modal-title' }, title), nodes, h('div', { class: 'inline-actions' }, confirmText && btn(confirmText, () => { close(); onConfirm(); }), btn(closeLabel, close, 'secondary')));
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
      if(game.cardMode) {
        const record=game.log.find(e=>e.kind==='project'&&e.round===number&&e.text.startsWith(roleNames[x.actor]+'執行「'+pr.name+'」'));
        return h('li',{},record?record.text:playerLabel(x.actor)+' · '+pr.name+' · '+pr.effect);
      }
      let effect = pr.id === 'build' ? '建設完成，提供適用行動折扣' : '準備下輪保護';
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
    return [p('三個虛構國家：海港國擅長物資、工業國擅長技術、商業國擅長預算。單人與兩位電腦玩家同桌；連線最多三人，同桌則共用裝置。手機直拿或橫放皆可遊玩。'),
      h('h3',{},'配給與補牌'),p('起始共 9 點資源，每種至少 1。每輪先由先手準備：各國固定本職補給 +2，並各補 1 張牌。起手 3 張，手牌最多 5 張；滿手時可用新牌替換一張舊牌，或保留原本 5 張。所有手牌正面呈現，不公開其他國家的手牌與庫存。'),
      h('h3',{},'骰子只決定危機強度'),p('共六輪。先公開危機，再由先手擲骰一次：1／2 輕微、3／4 一般、5／6 嚴重。骰子不發資源、不抽牌，也不對應地圖位置。畫面會顯示輪末預計損失；你們可以先出牌修復或減災。'),
      h('h3',{},'每國一次提案、一次出牌'),p('每回合可向另一國提出一次交換，對方能接受、拒絕或還價一次；還價不耗對方自己回合的提案機會。每方可提出 1～4 單位資源。之後選一張手牌，拖到亮起的位置，或點牌選位置，再確認出牌。也可以保留資源，略過出牌。'),
      h('h3',{},'自動交棒與結算'),p('確認出牌後自動交棒。若沒有合法出牌且已無提案機會，3 秒後自動略過，可以暫停。沒牌可出但還能交易時，會保留你的選擇。三國完成後自動結算；待回應的交易、補牌選擇與正在閱讀的視窗不會被跳過。連線由房主執行自動結算，其他玩家仍可手動結算。'),
      h('h3',{},'有效貢獻才得分'),p('有效修復、減災或建設的出牌繁榮 +1。修復已滿的服務或重複安排相同保護不給分。先交易再協助完成有效跨國行動，可獲協作獎勵，每國每輪最多額外 +1；交易本身與建設不產生協作分。'),
      h('h3',{},'建設與副作用'),p('每國最多兩處建設，之後在自己建設的地點執行適用行動可少付一點預算，每輪最多一次，不疊加且成本不會降到零。建設不再持續生產資源。停電會暫停指定設施的優惠；修復可解除。超載供電立即救急，但設備下輪失去優惠；優先徵用用較少資源改善民生，同時降低信任。詳細範圍、持續時間與解除方式見設施和卡牌。'),
      table(['卡牌','基本成本','可用設施','效果'],E.projects({cardMode:true,competitive:true}).map(x=>[x.name,costLabel(x.cost),turns.targets(x).map(z=>z.name).join('、'),x.effect])),
      h('h3',{},'共同存亡與繁榮排名'),p('民生、通訊與信任初始 4、上限 6。任一項在結算歸零，全體失敗。六輪後三項都至少 2，才以繁榮分數比較勝負，最高者獲勝，可並列。合作卡使下一輪總損失減少 2，優先保護衝擊最大的服務，不再增加補給，末輪不能使用。'),
      p('公平交易著重條件清楚與雙方自願，不代表固定一比一，也不等於 Fairtrade 商品認證。所有國家、骰子機率、損失與分數均是教學設定，遊戲勝敗不是學習成績。單人與同桌進度在本頁，重新整理會清除；連線房間保留六小時。')];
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
  function guideText() { return ['島嶼韌性｜活動企劃 v7.0.0',...C.guide.flatMap(s=>[s.title,s.text]),...rulesNodes().map(n=>n.textContent),'資料來源',...C.sources.map(s=>s.org+' '+s.title+' '+s.url)].join('\n\n'); }
  function reportText() { return ['島嶼韌性｜本次協商紀錄', '規則 ' + E.VERSION + ' · ' + E.SCENARIOS[game.scenario].code, E.outcome(game).title, E.METRICS.map((n, i) => n + '：' + game.metrics[i] + '/6').join('；'), '\n每輪取捨', ...game.rounds.map(r => '第' + r.number + '輪：' + (localNotes[r.number - 1] || r.note || '未填寫')), '\n協商過程', ...game.log.map(e => '第' + e.round + '輪 · ' + e.text), '\n我的可執行行動', reflection || '未填寫', '\n概念檢視作答（選項索引從1起算）', '前測：' + (preAnswers ? preAnswers.map(v => v + 1).join('、') : '未作答'), '後測：' + (postAnswers ? postAnswers.map(v => v + 1).join('、') : '未作答'), '\n本紀錄來自原創教學模擬，不代表真實政策效果、國家現況或正式學習成績。'].join('\n'); }
  function download(name, text) { const blob = new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' }); const url = URL.createObjectURL(blob); const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500); notify('已準備下載檔案。'); }
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&selectedProject&&!busy&&main.contains(e.target)){e.preventDefault();clearSelection();}});
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.view)));
  window.addEventListener('beforeunload', e => { if (mode !== 'online' && game && game.phase === 'playing' && (game.log.length || game.notes.some(Boolean))) { e.preventDefault(); e.returnValue = ''; } });
  view = 'home';
  window.addEventListener('online', () => { if (mode === 'online') syncRoom(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && mode === 'online') syncRoom(); });
  render(false);
})();
