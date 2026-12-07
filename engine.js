(function (root) {
  'use strict';
  const VERSION = '1.1.0';
  const RESOURCES = { m: '物資', t: '技術', b: '預算' };
  const ROLES = [
    { id: 'civil', name: '物資組', short: '物', specialty: 'm', resources: { m: 6, t: 1, b: 1 }, description: '掌握物資，讓基本需求獲得照顧。' },
    { id: 'engineer', name: '技術組', short: '技', specialty: 't', resources: { m: 1, t: 5, b: 2 }, description: '掌握技術，維持通訊與可靠資訊。' },
    { id: 'partner', name: '預算組', short: '預', specialty: 'b', resources: { m: 1, t: 1, b: 6 }, description: '掌握預算，協調跨境資源與支援。' }
  ];
  const METRICS = ['民生', '通訊', '信任'];
  const SCENARIOS = {
    classroom: { name: '課堂劇本', code: 'CLASS-01', shocks: [[3, 0, 1], [0, 3, 2], [2, 2, 2]] },
    challenge: { name: '挑戰劇本', code: 'CHALLENGE-01', shocks: [[3, 0, 2], [0, 4, 2], [3, 2, 2]] }
  };
  const PROJECTS = [
    { id: 'supply', name: '配送', cost: { m: 2, b: 2 }, metric: 0, amount: 2, description: '讓必要物資到達有需求的地方。', effect: '本輪民生 +2' },
    { id: 'repair', name: '維修', cost: { t: 2, b: 2 }, metric: 1, amount: 2, description: '投入技術與經費，維持必要聯繫。', effect: '本輪通訊 +2' },
    { id: 'verify', name: '查證', cost: { t: 1, b: 2 }, metric: 2, amount: 2, description: '核對原始資料，公開已知與未知。', effect: '本輪信任 +2' },
    { id: 'cooperate', name: '合作', cost: { m: 1, t: 1, b: 2 }, description: '現在投入，為下一輪準備備援與補給。', effect: '下一輪各項衝擊 −1，各角色本職補給額外 +1' }
  ];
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
  function newGame(scenario) {
    requireThat(Object.hasOwn(SCENARIOS, scenario), '請選擇有效劇本。');
    return { version: VERSION, scenario, phase: 'playing', round: 0, activeRole: 0, turnsDone: [false, false, false], placements: [], holdings: ROLES.map(r => copy(r.resources)), metrics: [4, 4, 4], acted: [false, false, false], used: [], pending: null, offerCount: 0, tradeCount: 0, currentProtection: false, nextProtection: false, interrupted: false, log: [], rounds: [], notes: ['', '', ''], preAnswers: null, postAnswers: null, reflection: '' };
  }
  function currentActor(s) {
    if (!s || s.phase !== 'playing' || !Number.isInteger(s.activeRole) || !ROLES[s.activeRole] || s.turnsDone[s.activeRole]) return null;
    return ROLES[s.activeRole].id;
  }
  function validateTrade(s, o) {
    requireThat(o && typeof o === 'object', '交換內容不完整。');
    const from = roleIndex(o.from), to = roleIndex(o.to);
    requireThat(from !== to, '請選擇另一位角色交易。');
    requireThat(Object.hasOwn(RESOURCES, o.giveKey) && Object.hasOwn(RESOURCES, o.wantKey), '請選擇有效資源。');
    requireThat(o.giveKey !== o.wantKey, '請交換不同種類的資源。');
    requireThat(Number.isInteger(o.giveQty) && o.giveQty >= 1 && o.giveQty <= 4 && Number.isInteger(o.wantQty) && o.wantQty >= 1 && o.wantQty <= 4, '每一方請提出 1–4 單位的整數資源。');
    requireThat(s.holdings[from][o.giveKey] >= o.giveQty, ROLES[from].name + '沒有足夠的' + RESOURCES[o.giveKey] + '。');
    requireThat(s.holdings[to][o.wantKey] >= o.wantQty, ROLES[to].name + '沒有足夠的' + RESOURCES[o.wantKey] + '。');
    return { from, to };
  }
  function offer(s, o) {
    playing(s); requireThat(currentActor(s) !== null, '所有角色已完成回合，請結算本輪。'); requireThat(!s.pending, '請先處理桌上的提案。'); validateTrade(s, o);
    requireThat(s.offerCount < 150, '本局提案已達上限，請完成本輪或重新開局。');
    const n = copy(s); n.offerCount += 1;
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
    addLog(n, 'trade', ROLES[from].name + '以 ' + o.giveQty + RESOURCES[o.giveKey] + '，向' + ROLES[to].name + '換得 ' + o.wantQty + RESOURCES[o.wantKey] + '。');
    return n;
  }
  function decline(s, id, counter) {
    playing(s); requireThat(s.pending && s.pending.id === id, '這份提案已處理。');
    const n = copy(s); addLog(n, counter ? 'counter' : 'decline', ROLES[roleIndex(s.pending.to)].name + (counter ? '提出修改，舊提案已撤下，尚未交換資源。' : '婉拒交換；雙方保留原有資源。')); n.pending = null; return n;
  }
  function projectReason(s, actor, id) {
    try { playing(s); const i = roleIndex(actor); const p = PROJECTS.find(x => x.id === id); requireThat(p, '找不到專案。');
      requireThat(!s.pending, '請先處理交換提案'); requireThat(!s.turnsDone[i], '此角色已結束本輪回合'); requireThat(!s.acted[i], '此角色本輪已執行專案');
      requireThat(!s.used.includes(id), '全組本輪已執行此專案'); requireThat(!(id === 'cooperate' && s.round === 2), '末輪沒有下一輪，無法啟動此協定');
      for (const [k, value] of Object.entries(p.cost)) requireThat(s.holdings[i][k] >= value, '還缺 ' + Math.max(0, value - s.holdings[i][k]) + ' ' + RESOURCES[k]);
      return '';
    } catch (e) { return e.message; }
  }
  // Low-level numeric API retained for compatibility. UI gameplay must use
  // placeProject, which also enforces the active player and a legal map target.
  function project(s, actor, id, expectedRound) {
    playing(s, expectedRound); const reason = projectReason(s, actor, id); requireThat(!reason, reason);
    const p = PROJECTS.find(x => x.id === id), i = roleIndex(actor), n = copy(s);
    for (const [k, v] of Object.entries(p.cost)) n.holdings[i][k] -= v;
    n.acted[i] = true; n.used.push(id);
    if (id === 'cooperate') n.nextProtection = true;
    else n.metrics[p.metric] = Math.min(6, n.metrics[p.metric] + p.amount);
    addLog(n, 'project', ROLES[i].name + '執行「' + p.name + '」。' + p.effect + '（狀態上限 6）。');
    return n;
  }
  function placementReason(s, actor, id, zoneId, expectedRound) {
    try {
      playing(s, expectedRound); roleIndex(actor);
      requireThat(currentActor(s) === actor, currentActor(s) ? '尚未輪到這個角色。' : '所有角色已完成回合，請結算本輪。');
      const zone = ZONES.find(x => x.id === zoneId);
      requireThat(zone, '請選擇有效的地圖位置。');
      requireThat(zone.allowedProjectIds.includes(id), '這張行動卡不能放在此位置。');
      const reason = projectReason(s, actor, id); requireThat(!reason, reason);
      return '';
    } catch (e) { return e.message; }
  }
  function placeProject(s, actor, id, zoneId, expectedRound) {
    const reason = placementReason(s, actor, id, zoneId, expectedRound); requireThat(!reason, reason);
    const n = project(s, actor, id, expectedRound);
    n.placements.push({ round: n.round + 1, actor, project: id, zone: zoneId });
    const zone = ZONES.find(x => x.id === zoneId);
    addLog(n, 'placement', ROLES[roleIndex(actor)].name + '將行動卡放在「' + zone.name + '」。');
    return n;
  }
  function endTurn(s, actor, expectedRound) {
    playing(s, expectedRound); const i = roleIndex(actor);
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
  function shock(s) { return SCENARIOS[s.scenario].shocks[s.round].map(v => Math.max(0, v - (s.currentProtection ? 1 : 0))); }
  function settle(s, expectedRound) {
    playing(s, expectedRound); requireThat(!s.pending, '還有待回應的交換提案。');
    requireThat(s.turnsDone.every(done => done === true), '請讓三個角色完成回合，再結算本輪。');
    const n = copy(s), losses = shock(s), before = n.metrics.slice();
    n.metrics = n.metrics.map((v, i) => Math.max(0, v - losses[i]));
    if (n.metrics.includes(0)) n.interrupted = true;
    n.rounds.push({ number: n.round + 1, before, after: n.metrics.slice(), losses, projects: n.used.slice(), holdings: copy(n.holdings), note: n.notes[n.round] });
    addLog(n, 'settle', '本輪結算：' + METRICS.map((x, i) => x + ' −' + losses[i]).join('、') + '。');
    if (n.round === 2) { n.phase = 'finished'; return n; }
    n.round += 1; n.currentProtection = n.nextProtection; n.nextProtection = false;
    ROLES.forEach((r, i) => { n.holdings[i][r.specialty] += n.currentProtection ? 3 : 2; });
    n.acted = [false, false, false]; n.used = []; n.turnsDone = [false, false, false]; n.activeRole = n.round % ROLES.length;
    addLog(n, 'income', '各角色本職資源補給 +' + (n.currentProtection ? 3 : 2) + (n.currentProtection ? '，跨境協定使本輪每項衝擊減 1。' : '。'));
    return n;
  }
  function note(s, text) { playing(s); requireThat(typeof text === 'string' && text.length <= 300, '本輪說明最多 300 字元。'); const n = copy(s); n.notes[n.round] = text; return n; }
  function outcome(s) { requireThat(s.phase === 'finished', '請先完成三輪。'); const reached = s.metrics.every(v => v >= 2); return { reached, title: reached ? (s.interrupted ? '服務恢復，合作仍有下一步' : '共同守住了基本服務') : '還有需求，等待下一個方案', interrupted: s.interrupted }; }
  const api = { VERSION, RESOURCES, ROLES, METRICS, SCENARIOS, PROJECTS, ZONES, newGame, currentActor, offer, accept, decline, project, projectReason, placementReason, placeProject, endTurn, shock, settle, note, outcome };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ISLAND_ENGINE = api;
})(typeof window !== 'undefined' ? window : globalThis);
