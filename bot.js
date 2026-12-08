(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.ISLAND_BOT = factory(root.ISLAND_ENGINE);
})(typeof window !== 'undefined' ? window : globalThis, function (E) {
  'use strict';
  if (!E) throw new Error('ISLAND_ENGINE must load before ISLAND_BOT.');

  const VERSION = '7.0.0';
  const MAX_OFFERS_PER_TURN = 2;
  const KEYS = Object.keys(E.RESOURCES);
  const VALUES = { m: 1, t: 1.2, b: 2 };
  const indexOf = actor => E.ROLES.findIndex(role => role.id === actor);
  const wait = reason => ({ type: 'wait', reason });
  const deficit = (value, target) => Math.max(0, target - value);

  function validState(s) {
    return s && s.phase === 'playing' && Object.hasOwn(E.SCENARIOS, s.scenario)
      && Number.isInteger(s.round) && s.round >= 0 && s.round < E.totalRounds(s)
      && Array.isArray(s.metrics) && s.metrics.length === 3 && s.metrics.every(Number.isFinite)
      && Array.isArray(s.holdings) && s.holdings.length === E.ROLES.length
      && s.holdings.every(hand => hand && KEYS.every(key => Number.isInteger(hand[key]) && hand[key] >= 0))
      && Array.isArray(s.used) && Array.isArray(s.log)
      && Array.isArray(s.acted) && s.acted.length === E.ROLES.length
      && Array.isArray(s.turnsDone) && s.turnsDone.length === E.ROLES.length;
  }

  // Scores are private planning preferences, never additional game effects.
  function projectValue(s, project) {
    if (!s.cardMode && s.used.includes(project.id) && project.id !== 'build') return -Infinity;
    const losses = E.shock(s);
    if (s.competitive) {
      const safe = s.metrics.every((v,i) => v-losses[i] >= 2);
      if (project.id === 'build') return safe ? 2 + (5-s.round)*0.65 : 0.1;
      if (project.id === 'cooperate') return s.round === 5 || s.nextProtection ? -Infinity : (safe ? 4.1 : 1.2);
      const at=project.metric, before=s.metrics[at]-losses[at], after=Math.min(6,s.metrics[at]+project.amount)-losses[at];
      return 2 + (deficit(before,1)-deficit(after,1))*18 + (deficit(before,2)-deficit(after,2))*7 + (after-before)*0.8;
    }

    if (project.id === 'cooperate') {
      if (s.round === 2 || s.nextProtection) return -Infinity;
      const nextLosses = E.SCENARIOS[s.scenario].shocks[s.round + 1];
      const relief = nextLosses.filter(value => value > 0).length;
      return relief * 1.5 + 1.2 - 2.1;
    }
    const at = project.metric;
    const before = Math.max(0, s.metrics[at] - losses[at]);
    const increased = Math.min(6, s.metrics[at] + project.amount);
    const after = Math.max(0, increased - losses[at]);
    const gain = after - before;
    if (gain <= 0) return -Infinity;
    let score = (deficit(before, 2) - deficit(after, 2)) * 8
      + (deficit(before, 3) - deficit(after, 3)) * 2 + gain * 0.25;
    if (s.round < 2) {
      const nextLoss = Math.max(0, E.SCENARIOS[s.scenario].shocks[s.round + 1][at] - (s.nextProtection ? 1 : 0));
      score += (deficit(Math.max(0, before - nextLoss), 2)
        - deficit(Math.max(0, after - nextLoss), 2)) * 0.8;
    }
    for (const [key, qty] of Object.entries(project.cost)) score -= qty * (key === 'b' ? 0.8 : 0.25);
    return score;
  }

  function bestAvailable(s, actor) {
    let score = 0;
    for (const project of E.projects(s)) {
      if (!E.projectReason(s, actor, project.id)) score = Math.max(score, projectValue(s, project));
    }
    return score;
  }

  function inventoryValue(hand) {
    // Diminishing value rewards filling a shortage over hoarding a specialty.
    return Math.log1p(hand.m) * 1.5 + Math.log1p(hand.t) * 1.8 + Math.log1p(hand.b) * 3;
  }

  function assessTrade(s, offer, accepted) {
    const recipient = indexOf(offer.to);
    const paid = offer.wantQty * (s.competitive ? 1 : VALUES[offer.wantKey]);
    const received = offer.giveQty * (s.competitive ? 1 : VALUES[offer.giveKey]);
    // This is a bot preference, not a restriction on trades between humans.
    if (paid > received * 2) return { accept: false, gain: -Infinity };
    const clear = { ...s, pending: null };
    let teamGain = 0;
    let receiverLoss = 0;
    for (const role of E.ROLES) {
      const before = bestAvailable(clear, role.id);
      const after = bestAvailable(accepted, role.id);
      teamGain += after - before;
      if (role.id === offer.to) receiverLoss = Math.max(0, before - after);
    }
    const ownGain = inventoryValue(accepted.holdings[recipient]) - inventoryValue(s.holdings[recipient]);
    const acceptable = receiverLoss <= Math.max(0, teamGain)
      && (ownGain >= -0.05 || (teamGain > 0.5 && ownGain >= -0.8));
    return { accept: acceptable, gain: teamGain + ownGain };
  }

  function offersThisTurn(s) {
    let count = 0;
    for (let i = s.log.length - 1; i >= 0; i -= 1) {
      const entry = s.log[i];
      if (entry.kind === 'turn' || entry.kind === 'settle') break;
      if (entry.kind === 'offer') count += 1;
    }
    return count;
  }

  function tradeCandidates(s, actor, bestScore) {
    const actorIndex = indexOf(actor);
    const candidates = [];
    for (const project of E.projects(s)) {
      const priority = projectValue(s, project);
      if (!(priority > Math.max(0, bestScore) + 0.3)) continue;
      const shortages = KEYS.filter(key => (project.cost[key] || 0) > s.holdings[actorIndex][key]);
      // One proposal must immediately unlock a useful project. No speculative loops.
      if (shortages.length !== 1) continue;
      const wantKey = shortages[0];
      const wantQty = project.cost[wantKey] - s.holdings[actorIndex][wantKey];
      if (wantQty > 4) continue;
      for (const role of E.ROLES) {
        if (role.id === actor) continue;
        const recipient = indexOf(role.id);
        if (s.holdings[recipient][wantKey] < wantQty) continue;
        for (const giveKey of KEYS) {
          if (giveKey === wantKey) continue;
          const spare = s.holdings[actorIndex][giveKey] - (project.cost[giveKey] || 0);
          for (let giveQty = 1; giveQty <= Math.min(4, spare); giveQty += 1) {
            const offer = { from: actor, to: role.id, giveKey, giveQty, wantKey, wantQty };
            let proposed, accepted;
            try {
              proposed = E.offer(s, offer);
              accepted = E.accept(proposed, proposed.pending.id);
            } catch (_) { continue; }
            if (E.projectReason(accepted, actor, project.id)) continue;
            const assessment = assessTrade(s, offer, accepted);
            if (!assessment.accept) continue;
            const ownGain = inventoryValue(accepted.holdings[actorIndex]) - inventoryValue(s.holdings[actorIndex]);
            const score = priority + assessment.gain * 0.08 + ownGain * 0.12 - giveQty * 0.03;
            candidates.push({ score, action: { type: 'offer', to: role.id, give: { key: giveKey, qty: giveQty }, want: { key: wantKey, qty: wantQty } } });
          }
        }
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    const seen = new Set();
    return candidates.filter(candidate => {
      const key = JSON.stringify(candidate.action);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function zoneValue(s, actor, zone, project) {
    if (!s.competitive) return 0;
    const owner=E.ZONE_OWNERS[zone.id], i=indexOf(actor), r=E.ROLES[owner];
    let value=owner!==i && s.partnerships.includes([actor,r.id].sort().join(':')) ? 1 : 0;
    if(project.id==='build') value += 1/(1+s.holdings[i][r.specialty]);
    return value;
  }
  function cardTargets(project) {
    return E.ZONES.filter(zone => project.id === 'build' || zone.allowedProjectIds.includes(project.id));
  }
  function cardCost(s, actor, project, zone) {
    return E.projectCost ? E.projectCost(s,actor,project.id,zone.id) : project.cost;
  }
  function cardValue(s, actor, project, zone) {
    const losses=E.shock(s), forecast=s.metrics.map((value,i)=>value-losses[i]);
    const safe=forecast.every(value=>value>=2);
    if(project.id==='build') {
      if(s.round>=E.totalRounds(s)-1 || (s.buildings||[]).filter(b=>b.actor===actor).length>=2) return -Infinity;
      return safe ? 0.7+(E.totalRounds(s)-1-s.round)*0.4 : 0.05;
    }
    if(project.id==='cooperate') return s.round>=E.totalRounds(s)-1 || s.nextProtection ? -Infinity : (safe ? 3.2 : 0.2);
    if(!Number.isInteger(project.metric)) return -Infinity;
    const next=s.metrics.slice();
    next[project.metric]=Math.min(6,next[project.metric]+project.amount);
    if(project.id==='requisition') next[2]-=1;
    const after=next.map((value,i)=>value-losses[i]);
    // An emergency card must not turn another surviving service into a collapse.
    if(after.some((value,i)=>value<=0&&forecast[i]>0)) return -Infinity;
    let score=0;
    for(let i=0;i<3;i++) {
      score+=(deficit(forecast[i],1)-deficit(after[i],1))*40;
      score+=(deficit(forecast[i],2)-deficit(after[i],2))*12;
      score+=(deficit(forecast[i],3)-deficit(after[i],3))*2;
      score+=(next[i]-s.metrics[i])*0.65;
    }
    const outcome=E.projectOutcome?.(s,actor,project.id,zone.id);
    if(outcome && !outcome.effective) return -Infinity;
    if(!outcome && next.every((value,i)=>value===s.metrics[i])) return -Infinity;
    score+=outcome?.score ?? 1;
    score-=(Object.values(cardCost(s,actor,project,zone)).reduce((a,b)=>a+b,0))*0.08;
    if(project.id==='overload' && (s.buildings||[]).some(b=>b.actor===actor&&b.zone===zone.id)) score-=0.4;
    return score;
  }
  function bestCard(s, actor) {
    const i=indexOf(actor), ownCards=s.hands[i]||[];
    let best=null;
    for(const project of E.projects(s).filter(p=>ownCards.includes(p.id))) {
      for(const zone of cardTargets(project)) {
        if(E.placementReason(s,actor,project.id,zone.id,s.round)) continue;
        const score=cardValue(s,actor,project,zone);
        if(score>0 && (!best||score>best.score)) best={score,action:{type:'project',projectId:project.id,zoneId:zone.id}};
      }
    }
    return best;
  }
  function handValue(s, actor, card, hand) {
    const project=E.projects(s).find(p=>p.id===card);
    if(!project) return -Infinity;
    if(project.id==='cooperate' && s.round===E.totalRounds(s)-1) return -100;
    if(project.id==='build' && (s.round===E.totalRounds(s)-1 || (s.buildings||[]).filter(b=>b.actor===actor).length>=2)) return -100;
    const own=s.holdings[indexOf(actor)];
    const costs=cardTargets(project).map(zone=>cardCost(s,actor,project,zone));
    const shortage=Math.min(...costs.map(cost=>KEYS.reduce((n,key)=>n+Math.max(0,(cost[key]||0)-own[key]),0)));
    const copies=hand.filter(id=>id===card).length;
    // Keep broad answers to future crises instead of filling the five slots with duplicates.
    let value=project.id==='build'?2:project.id==='cooperate'?4:5;
    if(Number.isInteger(project.metric)) value+=(6-s.metrics[project.metric])*1.5;
    if(project.id==='requisition') value-=Math.max(0,4-s.metrics[2])*2;
    value-=Math.max(0,copies-1)*2+shortage*0.7;
    return value;
  }
  function drawChoice(s,actor) {
    const i=indexOf(actor), incoming=s.drawChoices?.[i], hand=s.hands[i]||[];
    let replaceIndex=null;
    if(incoming) {
      const expanded=[...hand,incoming];
      const candidateValue=handValue(s,actor,incoming,expanded);
      let weakest=candidateValue;
      hand.forEach((id,index)=>{const value=handValue(s,actor,id,expanded);if(value<weakest){weakest=value;replaceIndex=index;}});
    }
    return {type:'resolveDraw',replaceIndex};
  }
  function evaluateCardTrade(s,actor,offer) {
    const i=indexOf(actor), own=s.holdings[i];
    if(own[offer.wantKey]<offer.wantQty) return false;
    const after={...own,[offer.wantKey]:own[offer.wantKey]-offer.wantQty,[offer.giveKey]:own[offer.giveKey]+offer.giveQty};
    const clear={...s,pending:null}, projected={...clear,holdings:s.holdings.map((v,j)=>j===i?after:v)};
    const unlock=(bestCard({...projected,activeRole:i,turnsDone:s.turnsDone.map((done,j)=>j===i?false:done)},actor)?.score||0)
      -(bestCard({...clear,activeRole:i,turnsDone:s.turnsDone.map((done,j)=>j===i?false:done)},actor)?.score||0);
    return offer.wantQty<=offer.giveQty*2 && (inventoryValue(after)>=inventoryValue(own)-0.15 || unlock>1);
  }
  function cardReply(s,actor) {
    const offer=s.pending, own=s.holdings[indexOf(actor)];
    if(evaluateCardTrade(s,actor,offer)) return {type:'accept',offerId:offer.id};
    if(!offer.countered && E.counter) {
      // A single explicit counter changes the quantities, not the other party's hidden stock.
      const giveQty=Math.min(offer.wantQty,own[offer.wantKey],offer.giveQty);
      const wantQty=offer.giveQty;
      if(giveQty>0 && (giveQty!==offer.wantQty || wantQty!==offer.giveQty)) {
        const asReceived={giveKey:offer.giveKey,giveQty:wantQty,wantKey:offer.wantKey,wantQty:giveQty};
        if(evaluateCardTrade(s,actor,asReceived)) return {type:'counter',offerId:offer.id,
          give:{key:offer.wantKey,qty:giveQty},want:{key:offer.giveKey,qty:wantQty}};
      }
    }
    return {type:'decline',offerId:offer.id};
  }
  // Card-game AI receives exactly the same private projection as a human.
  // It never evaluates a decision using another country's hidden inventory or hand.
  function chooseCards(full, actor, humans) {
    const s=E.viewFor(full,actor), i=indexOf(actor), own=s.holdings[i];
    if(s.allocationPending?.length) return wait('starting-resources');
    if(s.pending) {
      if(s.pending.to!==actor || humans.includes(actor)) return wait('awaiting-other');
      return cardReply(s,actor);
    }
    if(s.drawPending?.includes(actor)) return drawChoice(s,actor);
    if(s.drawPending?.length) return wait('awaiting-draw-choice');
    if(E.currentActor(s)!==actor) return wait('not-your-turn');
    if(!s.prepared && E.prepareRound) return {type:'prepareRound'};
    if(!s.rolled) return {type:'roll'};
    const best=bestCard(s,actor);
    if(E.canOffer ? E.canOffer(s,actor) : s.tradeAttempts[i]<1) {
      let proposal=null;
      for(const project of E.projects(s).filter(p=>s.hands[i].includes(p.id))) {
        for(const zone of cardTargets(project)) {
          const priority=cardValue(s,actor,project,zone);
          if(!(priority>(best?.score||0)+0.3)) continue;
          const cost=cardCost(s,actor,project,zone), missing=KEYS.filter(k=>(cost[k]||0)>own[k]);
          if(missing.length!==1) continue;
          const wantKey=missing[0],wantQty=cost[wantKey]-own[wantKey];
          if(wantQty>4) continue;
          const giveKey=KEYS.filter(k=>k!==wantKey && own[k]-(cost[k]||0)>=wantQty).sort((a,b)=>own[b]-own[a])[0];
          if(!giveKey) continue;
          const to=E.ROLES.find(r=>r.id!==actor&&r.specialty===wantKey)||E.ROLES.find(r=>r.id!==actor);
          if(!proposal || priority>proposal.score) proposal={score:priority,action:{type:'offer',to:to.id,
            give:{key:giveKey,qty:wantQty},want:{key:wantKey,qty:wantQty}}};
        }
      }
      if(proposal) return proposal.action;
    }
    return best ? best.action : {type:'endTurn'};
  }
  function choose(s, actor, options) {
    const humans = Array.isArray(options && options.humanRoles) ? options.humanRoles : [];
    if (indexOf(actor) < 0) return wait('unknown-role');
    if (humans.includes(actor)) return wait('human-controlled');
    if (s && s.phase === 'finished') return wait('game-finished');
    if(s?.cardMode) return chooseCards(s,actor,humans);
    if (!validState(s)) return wait('invalid-state');

    if (s.pending) {
      if (humans.includes(s.pending.to)) return wait('awaiting-human');
      if (s.pending.to !== actor) return wait('awaiting-other-bot');
      try {
        const accepted = E.accept(s, s.pending.id);
        return { type: assessTrade(s, s.pending, accepted).accept ? 'accept' : 'decline', offerId: s.pending.id };
      } catch (_) {
        return { type: 'decline', offerId: s.pending.id };
      }
    }

    const active = E.currentActor(s);
    if (active === null) return wait('round-complete');
    if (active !== actor) return wait('not-your-turn');
    if (s.competitive && !s.rolled) return {type:'roll'};
    if (s.acted[indexOf(actor)]) return { type: 'endTurn' };

    let best = null;
    for (const project of E.projects(s)) {
      const zone = E.ZONES.filter(target => !E.placementReason(s, actor, project.id, target.id, s.round)).sort((a,b)=>zoneValue(s,actor,b,project)-zoneValue(s,actor,a,project))[0];
      if (!zone) continue;
      const score = projectValue(s, project) + zoneValue(s,actor,zone,project);
      if (score > 0 && (!best || score > best.score)) best = { score, action: { type: 'project', projectId: project.id, zoneId: zone.id } };
    }
    const attempts = offersThisTurn(s);
    if (attempts < MAX_OFFERS_PER_TURN && s.offerCount < 150) {
      const candidates = tradeCandidates(s, actor, best ? best.score : 0);
      // After a refusal, choose a different ranked proposal instead of repeating it.
      if (candidates[attempts]) return candidates[attempts].action;
    }
    return best ? best.action : { type: 'endTurn' };
  }

  return Object.freeze({ VERSION, MAX_OFFERS_PER_TURN, choose });
});
