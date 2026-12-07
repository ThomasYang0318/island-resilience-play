(function (root) {
  'use strict';
  const VERSION = '5.0.0';
  const RESOURCES = { m: '物資', t: '技術', b: '預算' };
  const ROLES = [
    { id: 'civil', name: '海港國', short: '物', specialty: 'm', resources: { m: 6, t: 1, b: 1 }, description: '掌握物資，讓基本需求獲得照顧。' },
    { id: 'engineer', name: '工業國', short: '技', specialty: 't', resources: { m: 1, t: 5, b: 2 }, description: '掌握技術，維持通訊與可靠資訊。' },
    { id: 'partner', name: '商業國', short: '預', specialty: 'b', resources: { m: 1, t: 1, b: 6 }, description: '掌握預算，協調跨境資源與支援。' }
  ];
  const METRICS = ['民生', '通訊', '信任'];
  const SCENARIOS = {
    cards: {name:'一般',code:'CARDS-06',competitive:true,cards:true,rounds:6},
    cardsHard: {name:'挑戰',code:'CARDS-HARD-06',competitive:true,cards:true,rounds:6},
    competition: { name: '一般', code: 'TRADE-06', competitive: true, rounds: 6 },
    competitionHard: { name: '挑戰', code: 'TRADE-HARD-06', competitive: true, rounds: 6 },
    classroom: { name: '課堂劇本', code: 'CLASS-01', shocks: [[3, 0, 1], [0, 3, 2], [2, 2, 2]] },
    challenge: { name: '挑戰劇本', code: 'CHALLENGE-01', shocks: [[3, 0, 2], [0, 4, 2], [3, 2, 2]] }
  };
  const PROJECTS = [
    { id: 'supply', name: '配送', piece: 'ship', shortEffect: '民生 +2', cost: { m: 2, b: 2 }, metric: 0, amount: 2, description: '讓必要物資到達有需求的地方。', effect: '本輪民生 +2' },
    { id: 'repair', name: '維修', piece: 'antenna', shortEffect: '通訊 +2', cost: { t: 2, b: 2 }, metric: 1, amount: 2, description: '投入技術與經費，維持必要聯繫。', effect: '本輪通訊 +2' },
    { id: 'verify', name: '查證', piece: 'search', shortEffect: '信任 +2', cost: { t: 1, b: 2 }, metric: 2, amount: 2, description: '核對原始資料，公開已知與未知。', effect: '本輪信任 +2' },
    { id: 'cooperate', name: '合作', piece: 'pact', shortEffect: '下輪保護', cost: { m: 1, t: 1, b: 2 }, description: '現在投入，為下一輪準備備援與補給。', effect: '下一輪各項衝擊 −1，各角色本職補給額外 +1' }
  ];
  const BUILD = { id:'build', name:'建設', piece:'harbor', shortEffect:'每輪補給 +1', cost:{m:2,t:1,b:1}, description:'投資一處產業，下輪起取得當地特產。', effect:'繁榮 +2；下輪起每輪取得當地資源 +1（每國最多 2 處）' };
  const ZONE_OWNERS = {harbor:0,city:0,relay:1,south:1,north:2,route:2};
  const EVENTS = [
    {name:'航運延誤',losses:[2,0,1],topic:0}, {name:'海纜故障',losses:[0,2,1],topic:1},
    {name:'資訊混亂',losses:[1,0,2],topic:1}, {name:'跨境協調',losses:[1,1,1],topic:2},
    {name:'能源運輸',losses:[2,1,0],topic:0}, {name:'規格不合',losses:[0,1,2],topic:2}
  ];
  // Card-mode costs are data, not view overrides. Historical numeric scenarios
  // retain their original budget cost; all new gameplay/AI/UI use projects(state).
  const CARD_PROJECTS = PROJECTS.map(project=>({...project,cost:{...project.cost,b:1}}));
  function freezeRules(value) { if(value&&typeof value==='object') { Object.values(value).forEach(freezeRules); Object.freeze(value); } return value; }
  [PROJECTS,CARD_PROJECTS,BUILD].forEach(freezeRules);
  const projects = s => { const list=s?.cardMode?CARD_PROJECTS:PROJECTS; return s?.competitive?[...list,BUILD]:list; };
  const totalRounds = s => s?.competitive ? 6 : 3;
  const pairKey = (a,b) => [a,b].sort().join(':');
  const ZONES = Object.freeze([
    { id: 'harbor', name: '港口', country: '主島', type: 'port', allowedProjectIds: ['supply'] },
    { id: 'city', name: '城鎮', country: '主島', type: 'city', allowedProjectIds: ['supply', 'verify'] },
    { id: 'relay', name: '通訊主站', country: '主島', type: 'relay', allowedProjectIds: ['repair', 'verify'] },
    { id: 'north', name: '支援站', country: '北島', type: 'partner', allowedProjectIds: ['cooperate'] },
    { id: 'south', name: '通訊副站', country: '南島', type: 'partner', allowedProjectIds: ['repair', 'verify'] },
    { id: 'route', name: '轉運站', country: '公共航線', type: 'route', allowedProjectIds: ['supply', 'cooperate'] }
  ].map(zone => Object.freeze({ ...zone, allowedProjectIds: Object.freeze(zone.allowedProjectIds) })));
  const copy = x => JSON.parse(JSON.stringify(x));
  function requireThat(ok, message) { if (!ok) throw new Error(message); }
  function playing(s, round) { requireThat(s && s.phase === 'playing', '本局已結束，請開始新局。'); if (round !== undefined) requireThat(round === s.round, '回合已更新，請重新操作。'); }
  function roleIndex(id) { const i = ROLES.findIndex(r => r.id === id); requireThat(i >= 0, '找不到這個角色。'); return i; }
  function addLog(s, kind, text) { s.log.push({ kind, text, round: s.round + 1 }); }
  // Domain objects own their invariants; the public pure functions below keep
  // serializable snapshots for local play, server authority and saved rooms.
  class StartingResources {
    static total = 9;
    static minimum = 1;
    static validate(resources) {
      requireThat(resources && typeof resources === 'object' && !Array.isArray(resources) && Object.keys(resources).length === 3 && Object.keys(RESOURCES).every(k => Object.hasOwn(resources,k)), '請分配物資、技術與預算。');
      requireThat(Object.values(resources).every(n => Number.isInteger(n) && n >= StartingResources.minimum), '每種資源至少 1 點，請使用整數。');
      requireThat(Object.values(resources).reduce((a,b)=>a+b,0) === StartingResources.total, '起始資源合計必須為 9 點。');
      return {...resources};
    }
  }
  class CardDeck {
    constructor(state) { this.state = state; }
    draw(index) {
      const state = this.state;
      if (state.hands[index].length >= 7) return null;
      if (!state.deck.length) { state.deck = shuffle(state.discard); state.discard = []; }
      if (!state.deck.length) return null;
      const card = state.deck.pop(); state.hands[index].push(card); return card;
    }
    discard(index,id) {
      const position = this.state.hands[index].indexOf(id);
      requireThat(position >= 0, '手上沒有這張牌');
      this.state.hands[index].splice(position,1); this.state.discard.push(id);
    }
  }
  function newGame(scenario, options = {}) {
    requireThat(Object.hasOwn(SCENARIOS, scenario), '請選擇有效劇本。');
    const state = { version: VERSION, scenario, phase: 'playing', round: 0, activeRole: 0, turnsDone: [false, false, false], placements: [], holdings: ROLES.map(r => copy(r.resources)), metrics: [4, 4, 4], acted: [false, false, false], used: [], pending: null, offerCount: 0, tradeCount: 0, currentProtection: false, nextProtection: false, interrupted: false, log: [], rounds: [], notes: ['', '', ''], preAnswers: null, postAnswers: null, reflection: '' };
    if (SCENARIOS[scenario].competitive) Object.assign(state, { competitive:true, rolled:false, dice:null, event:null, scores:[0,0,0], partnerships:[], buildings:[], collapsed:false, notes:Array(6).fill(''), holdings:ROLES.map(r => ({m:2,t:2,b:2,[r.specialty]:5})) });
    if (SCENARIOS[scenario].cards) {
      state.cardMode = true; state.hands = [[],[],[]]; state.discard = [];
      state.deck = shuffle(Array.from({length:9},()=>projects(state).map(p=>p.id)).flat());
      for (let deal=0;deal<3;deal++) for(let i=0;i<3;i++) state.hands[i].push(state.deck.pop());
      state.tradeAttempts = [0,0,0];
      state.allocationPending = [...new Set(options.allocationRoles || [])];
      state.allocationPending.forEach(roleIndex);
      state.allocationPending.forEach(id => { state.holdings[roleIndex(id)] = {m:3,t:3,b:3}; });
    }
    return state;
  }
  function currentActor(s) {
    if (!s || s.phase !== 'playing' || !Number.isInteger(s.activeRole) || !ROLES[s.activeRole] || s.turnsDone[s.activeRole]) return null;
    return ROLES[s.activeRole].id;
  }
  function shuffle(cards) {
    const result=cards.slice();
    for(let i=result.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1)); [result[i],result[j]]=[result[j],result[i]]; }
    return result;
  }
  function allocate(s, actor, resources) {
    playing(s); const i = roleIndex(actor);
    requireThat(s.cardMode && s.round === 0 && !s.rolled && s.allocationPending?.includes(actor), '起始配給已確認，不能再次修改。');
    const allocation = StartingResources.validate(resources), n = copy(s);
    n.holdings[i] = allocation;
    n.allocationPending = n.allocationPending.filter(id => id !== actor);
    addLog(n,'allocation',ROLES[i].name + '已完成起始配給。');
    return n;
  }
  function viewFor(s,actor) {
    if (!s) return s;
    const n=copy(s), i=roleIndex(actor);
    n.holdings=n.holdings.map((stock,j)=>j===i?stock:null);
    if(n.hands) n.hands=n.hands.map((hand,j)=>j===i?hand:null);
    n.rounds=n.rounds.map(({holdings,...round})=>round);
    if(n.deck) { n.deckCount=n.deck.length; delete n.deck; }
    if(n.discard) { n.discardCount=n.discard.length; delete n.discard; }
    return n;
  }
  function validateTrade(s, o, completing = true) {
    requireThat(o && typeof o === 'object', '交換內容不完整。');
    const from = roleIndex(o.from), to = roleIndex(o.to);
    requireThat(from !== to, '請選擇另一位角色交易。');
    requireThat(Object.hasOwn(RESOURCES, o.giveKey) && Object.hasOwn(RESOURCES, o.wantKey), '請選擇有效資源。');
    requireThat(o.giveKey !== o.wantKey, '請交換不同種類的資源。');
    requireThat(Number.isInteger(o.giveQty) && o.giveQty >= 1 && o.giveQty <= 4 && Number.isInteger(o.wantQty) && o.wantQty >= 1 && o.wantQty <= 4, '每一方請提出 1–4 單位的整數資源。');
    requireThat(s.holdings[from][o.giveKey] >= o.giveQty, ROLES[from].name + '沒有足夠的' + RESOURCES[o.giveKey] + '。');
    if (completing || !s.cardMode) requireThat(s.holdings[to]?.[o.wantKey] >= o.wantQty, s.cardMode ? '目前無法完成這筆交換。' : ROLES[to].name + '沒有足夠的' + RESOURCES[o.wantKey] + '。');
    return { from, to };
  }
  function offer(s, o) {
    playing(s); requireThat(!s.competitive || s.rolled, '請先擲骰，確認本輪補給與事件。'); requireThat(currentActor(s) !== null, '所有角色已完成回合，請結算本輪。'); requireThat(!s.pending, '請先處理桌上的提案。'); validateTrade(s, o, false);
    if(s.cardMode) { requireThat(currentActor(s) === o.from, '尚未輪到你。'); requireThat(s.tradeAttempts[roleIndex(o.from)] < 1, '本回合已提出過交易，請選牌或略過。'); }
    requireThat(s.offerCount < 150, '本局提案已達上限，請完成本輪或重新開局。');
    const n = copy(s); n.offerCount += 1; if(n.cardMode) n.tradeAttempts[roleIndex(o.from)] += 1;
    n.pending = { from: o.from, to: o.to, giveKey: o.giveKey, giveQty: o.giveQty, wantKey: o.wantKey, wantQty: o.wantQty, id: n.offerCount };
    addLog(n, 'offer', ROLES[roleIndex(o.from)].name + '提出交換，等待' + ROLES[roleIndex(o.to)].name + '回應。');
    return n;
  }
  function accept(s, id) {
    playing(s); requireThat(s.pending && s.pending.id === id, '這份提案已處理，無法再次成交。');
    const o = s.pending, { from, to } = validateTrade(s, o), n = copy(s);
    n.holdings[from][o.giveKey] -= o.giveQty; n.holdings[to][o.giveKey] += o.giveQty;
    n.holdings[to][o.wantKey] -= o.wantQty; n.holdings[from][o.wantKey] += o.wantQty;
    n.pending = null; n.tradeCount += 1;
    if (n.competitive) { const key = pairKey(o.from,o.to); if (!n.partnerships.includes(key)) n.partnerships.push(key); }
    addLog(n, 'trade', ROLES[from].name + '以 ' + o.giveQty + RESOURCES[o.giveKey] + '，向' + ROLES[to].name + '換得 ' + o.wantQty + RESOURCES[o.wantKey] + '。');
    return n;
  }
  function decline(s, id, counter) {
    playing(s); requireThat(s.pending && s.pending.id === id, '這份提案已處理。');
    const n = copy(s); addLog(n, counter ? 'counter' : 'decline', ROLES[roleIndex(s.pending.to)].name + (counter ? '提出修改，舊提案已撤下，尚未交換資源。' : '婉拒交換；雙方保留原有資源。')); n.pending = null; return n;
  }
  function projectReason(s, actor, id) {
    try { playing(s); const i = roleIndex(actor); const p = projects(s).find(x => x.id === id); requireThat(p, '找不到專案。');
      requireThat(!s.competitive || s.rolled, '先擲骰');
      requireThat(!s.cardMode || s.hands[i]?.includes(id), '手上沒有這張牌');
      requireThat(!(id === 'build' && s.buildings.filter(b => b.actor === actor).length >= 2), '最多建設 2 處');
      requireThat(!s.pending, '請先處理交換提案'); requireThat(!s.turnsDone[i], '此角色已結束本輪回合'); requireThat(!s.acted[i], '此角色本輪已執行專案');
      requireThat(s.cardMode || id === 'build' || !s.used.includes(id), '全組本輪已執行此專案'); requireThat(!(id === 'cooperate' && s.round === totalRounds(s)-1), '末輪沒有下一輪，無法啟動此協定');
      for (const [k, value] of Object.entries(p.cost)) requireThat(s.holdings[i][k] >= value, '還缺 ' + Math.max(0, value - s.holdings[i][k]) + ' ' + RESOURCES[k]);
      return '';
    } catch (e) { return e.message; }
  }
  // Low-level numeric API retained for compatibility. UI gameplay must use
  // placeProject, which also enforces the active player and a legal map target.
  function project(s, actor, id, expectedRound) {
    playing(s, expectedRound); const reason = projectReason(s, actor, id); requireThat(!reason, reason);
    const p = projects(s).find(x => x.id === id), i = roleIndex(actor), n = copy(s);
    for (const [k, v] of Object.entries(p.cost)) n.holdings[i][k] -= v;
    n.acted[i] = true; n.used.push(id);
    if(n.cardMode) new CardDeck(n).discard(i,id);
    if (id === 'cooperate') n.nextProtection = true;
    else if (id !== 'build') n.metrics[p.metric] = Math.min(6, n.metrics[p.metric] + p.amount);
    if (n.competitive) n.scores[i] += 2;
    addLog(n, 'project', ROLES[i].name + '執行「' + p.name + '」。' + p.effect + '（狀態上限 6）。');
    return n;
  }
  function placementReason(s, actor, id, zoneId, expectedRound) {
    try {
      playing(s, expectedRound); roleIndex(actor);
      requireThat(currentActor(s) === actor, currentActor(s) ? '尚未輪到這個角色。' : '所有角色已完成回合，請結算本輪。');
      const zone = ZONES.find(x => x.id === zoneId);
      requireThat(zone, '請選擇有效的地圖位置。');
      requireThat(zone.allowedProjectIds.includes(id) || (s.competitive && id === 'build'), '這張行動卡不能放在此位置。');
      requireThat(!(s.competitive && id === 'build' && s.buildings.some(b => b.zone === zoneId)), '此處已有建設，請選其他位置。');
      const reason = projectReason(s, actor, id); requireThat(!reason, reason);
      return '';
    } catch (e) { return e.message; }
  }
  function placeProject(s, actor, id, zoneId, expectedRound) {
    const reason = placementReason(s, actor, id, zoneId, expectedRound); requireThat(!reason, reason);
    const n = project(s, actor, id, expectedRound);
    n.placements.push({ round: n.round + 1, actor, project: id, zone: zoneId });
    const zone = ZONES.find(x => x.id === zoneId);
    if (n.competitive) {
      const owner = ZONE_OWNERS[zoneId], i = roleIndex(actor);
      if (id === 'build') n.buildings.push({actor,zone:zoneId,resource:ROLES[owner].specialty});
      if (owner !== i && n.partnerships.includes(pairKey(actor,ROLES[owner].id))) {
        n.scores[i] += 1; n.scores[owner] += 1;
        addLog(n,'partnership',ROLES[i].name + '與' + ROLES[owner].name + '先交易後完成跨國項目，雙方繁榮各 +1。');
      }
    }
    addLog(n, 'placement', ROLES[roleIndex(actor)].name + '將行動卡放在「' + zone.name + '」。');
    return n.cardMode ? endTurn(n,actor,expectedRound) : n;
  }
  function endTurn(s, actor, expectedRound) {
    playing(s, expectedRound); requireThat(!s.competitive || s.rolled, '請先擲骰。'); const i = roleIndex(actor);
    requireThat(currentActor(s) === actor, currentActor(s) ? '尚未輪到這個角色。' : '所有角色已完成回合，請結算本輪。');
    requireThat(!s.pending, '還有待回應的交換提案。');
    const n = copy(s); n.turnsDone[i] = true; n.activeRole = null;
    for (let step = 1; step < ROLES.length; step += 1) {
      const next = (i + step) % ROLES.length;
      if (!n.turnsDone[next]) { n.activeRole = next; break; }
    }
    addLog(n, 'turn', ROLES[i].name + (n.acted[i] ? '完成本輪行動。' : '保留資源，略過本輪專案。'));
    return n;
  }
  function shock(s) { return (s.competitive ? (s.event === null ? [0,0,0] : EVENTS[s.event].losses.map((v,i) => v + (['competitionHard','cardsHard'].includes(s.scenario) && i === EVENTS[s.event].losses.indexOf(Math.max(...EVENTS[s.event].losses)) ? 1 : 0))) : SCENARIOS[s.scenario].shocks[s.round]).map(v => Math.max(0, v - (s.currentProtection ? 1 : 0))); }
  function settle(s, expectedRound) {
    playing(s, expectedRound); requireThat(!s.pending, '還有待回應的交換提案。');
    requireThat(s.turnsDone.every(done => done === true), '請讓三個角色完成回合，再結算本輪。');
    const n = copy(s), losses = shock(s), before = n.metrics.slice();
    n.metrics = n.metrics.map((v, i) => Math.max(0, v - losses[i]));
    if (n.metrics.includes(0)) n.interrupted = true;
    n.rounds.push({ number: n.round + 1, before, after: n.metrics.slice(), losses, projects: n.used.slice(), holdings: copy(n.holdings), note: n.notes[n.round] });
    addLog(n, 'settle', '本輪結算：' + METRICS.map((x, i) => x + ' −' + losses[i]).join('、') + '。');
    if (n.competitive && n.metrics.includes(0)) { n.collapsed = true; n.phase = 'finished'; return n; }
    if (n.round === totalRounds(n)-1) { n.phase = 'finished'; return n; }
    n.round += 1; n.currentProtection = n.nextProtection; n.nextProtection = false;
    if (!n.competitive) ROLES.forEach((r, i) => { n.holdings[i][r.specialty] += n.currentProtection ? 3 : 2; });
    else { n.rolled = false; n.dice = null; n.event = null; n.partnerships = []; }
    if(n.cardMode) n.tradeAttempts=[0,0,0];
    n.acted = [false, false, false]; n.used = []; n.turnsDone = [false, false, false]; n.activeRole = n.round % ROLES.length;
    if (!n.competitive) addLog(n, 'income', '各角色本職資源補給 +' + (n.currentProtection ? 3 : 2) + (n.currentProtection ? '，跨境協定使本輪每項衝擊減 1。' : '。'));
    return n;
  }
  function note(s, text) { playing(s); requireThat(typeof text === 'string' && text.length <= 300, '本輪說明最多 300 字元。'); const n = copy(s); n.notes[n.round] = text; return n; }
  function randomFace() {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) { const x = new Uint32Array(1); do { crypto.getRandomValues(x); } while (x[0] >= 4294967292); return x[0] % 6 + 1; }
    return Math.floor(Math.random()*6)+1;
  }
  function roll(s, actor, expectedRound, faceSource = randomFace) {
    playing(s, expectedRound); requireThat(s.competitive && !s.rolled, '本輪已擲骰。');
    requireThat(!s.allocationPending?.length, '請等三國完成起始配給。');
    requireThat(currentActor(s) === actor, '請由本輪先手擲骰。'); requireThat(!s.pending,'請先處理交易。');
    const face = faceSource(); requireThat(Number.isInteger(face) && face >= 1 && face <= 6, '骰子結果無效。');
    const n = copy(s), key = ['m','m','t','t','b','b'][face-1]; n.dice = face; n.event = face-1; n.rolled = true;
    ROLES.forEach((r,i) => { n.holdings[i][r.specialty] += n.currentProtection ? 3 : 2; n.holdings[i][key] += 1; });
    if(n.cardMode) { const deck = new CardDeck(n); ROLES.forEach((r,i)=>deck.draw(i)); }
    n.buildings.forEach(b => { n.holdings[roleIndex(b.actor)][b.resource] += 1; });
    addLog(n,'dice','擲出 '+face+'：'+EVENTS[face-1].name+'。各國本職補給 +'+(n.currentProtection?3:2)+'、'+RESOURCES[key]+' +1；既有建設收取產出。');
    return n;
  }
  function outcome(s) {
    requireThat(s.phase === 'finished', '請先完成本局。');
    const reached = !s.collapsed && s.metrics.every(v => v >= 2);
    if (s.competitive) {
      const best = Math.max(...s.scores), winners = reached ? ROLES.filter((r,i) => s.scores[i] === best).map(r=>r.id) : [];
      return {reached, winners, interrupted:s.interrupted, title:reached ? winners.map(id=>ROLES[roleIndex(id)].name).join('、') + (winners.length>1?'並列勝出':'勝出') : '共同服務不足，三國皆未獲勝'};
    }
    return {reached, title:reached ? (s.interrupted ? '服務恢復，合作仍有下一步' : '共同守住了基本服務') : '還有需求，等待下一個方案', interrupted:s.interrupted};
  }
  const api = { VERSION, StartingResources, CardDeck, allocate, viewFor, BUILD, ZONE_OWNERS, EVENTS, projects, totalRounds, roll, RESOURCES, ROLES, METRICS, SCENARIOS, PROJECTS, ZONES, newGame, currentActor, offer, accept, decline, project, projectReason, placementReason, placeProject, endTurn, shock, settle, note, outcome };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ISLAND_ENGINE = api;
})(typeof window !== 'undefined' ? window : globalThis);
