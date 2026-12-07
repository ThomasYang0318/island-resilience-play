(function (root) {
  'use strict';
  /** Maps commands in one place; no DOM, storage or network side effects. */
  class GameActionDispatcher {
    constructor(engine) { this.engine = engine; }
    local(state, actor, action) {
      const E = this.engine, a = action, round = a.round ?? state.round;
      switch (a.type) {
        case 'allocate': return E.allocate(state,actor,a.resources);
        case 'roll': return E.roll(state,actor,round);
        case 'project': return E.placeProject(state,actor,a.projectId,a.zoneId,round);
        case 'endTurn': return E.endTurn(state,actor,round);
        case 'settle': return E.settle(state,round);
        case 'offer': return E.offer(state,{...a,from:actor});
        case 'accept': return E.accept(state,a.offerId);
        case 'decline': return E.decline(state,a.offerId,false);
        case 'counter': return E.offer(E.decline(state,a.offerId,true),{...a,from:actor});
        default: throw new Error('無法執行此動作。');
      }
    }
    online(action, revision) {
      const {round,giveKey,giveQty,wantKey,wantQty,to,...rest} = action;
      return ['offer','counter'].includes(action.type)
        ? {...rest,revision,...(action.type==='offer'?{to}:{}),give:{key:giveKey,qty:giveQty},want:{key:wantKey,qty:wantQty}}
        : {...rest,revision};
    }
  }
  class TradeDraft {
    constructor(engine, from) {
      this.engine = engine;
      const giveKey = engine.ROLES.find(r=>r.id===from).specialty;
      this.value = {from,to:engine.ROLES.find(r=>r.id!==from).id,giveKey,giveQty:1,wantKey:giveKey==='b'?'m':'b',wantQty:1};
    }
    static reason(engine,state,draft) {
      if (!draft) return '請選擇交換內容。';
      if (draft.giveKey===draft.wantKey) return '請選擇不同種類的資源。';
      if ([draft.giveQty,draft.wantQty].some(q=>!Number.isInteger(q)||q<1||q>4)) return '每方數量需為 1–4。';
      const i=engine.ROLES.findIndex(r=>r.id===draft.from), stock=state.holdings[i];
      if (!stock||stock[draft.giveKey]<draft.giveQty) return '你交出的資源不足，請調整數量。';
      if (state.cardMode&&state.tradeAttempts[i]>=1) return '本回合已提出交易，請選牌或略過。';
      return '';
    }
  }
  class AllocationDraft {
    constructor(resources={m:3,t:3,b:3}) { this.reset(resources); }
    reset(resources={m:3,t:3,b:3}) { this.resources={...resources}; return this; }
    get total() { return Object.values(this.resources).reduce((sum,n)=>sum+n,0); }
    adjust(key,delta) {
      if (!Object.hasOwn(this.resources,key)||![-1,1].includes(delta)) return false;
      if (this.resources[key]+delta<1 || (delta>0&&this.total>=9)) return false;
      this.resources[key]+=delta; return true;
    }
    toJSON() { return {...this.resources}; }
  }
  /** Pure view models keep rule explanations consistent across map and dialogs. */
  class TurnPresenter {
    constructor(engine) { this.engine=engine; }
    targets(project) {
      const E=this.engine;
      return E.ZONES.filter(z=>project.id==='build'||z.allowedProjectIds.includes(project.id))
        .map(z=>({id:z.id,name:z.name,country:E.ROLES[E.ZONE_OWNERS[z.id]].name}));
    }
    rollReceipt(before,after,owner) {
      const E=this.engine;
      if (!before||!after||!after.cardMode||before.round!==after.round||before.rolled||!after.rolled) return null;
      const i=E.ROLES.findIndex(r=>r.id===owner), prior=before.holdings?.[i], next=after.holdings?.[i];
      if (!prior||!next) return null;
      return {round:after.round,face:after.dice,event:E.EVENTS[after.event].name,losses:E.shock(after),
        resources:Object.fromEntries(Object.keys(E.RESOURCES).map(k=>[k,next[k]-prior[k]]).filter(([,v])=>v>0)),
        drawn:Math.max(0,(after.hands?.[i]?.length||0)-(before.hands?.[i]?.length||0))};
    }
    placementEffect(state,project,zone,actor) {
      const E=this.engine, owner=zone&&E.ROLES[E.ZONE_OWNERS[zone.id]];
      const bonus=owner&&owner.id!==actor&&(state.partnerships||[]).includes([actor,owner.id].sort().join(':'));
      let effect;
      if(project.id==='build') effect=state.round===E.totalRounds(state)-1 ? '末輪不再產出，本局僅加繁榮' : owner ? '下輪起每輪'+E.RESOURCES[owner.specialty]+' +1' : '下輪起取得落點國家的特產';
      else if(project.id==='cooperate') effect=state.nextProtection ? '下輪保護已安排，重複合作不會疊加' : '下輪各項損失 −1、特產補給 +1';
      else {
        const gain=Math.min(project.amount,Math.max(0,6-state.metrics[project.metric]));
        effect=E.METRICS[project.metric]+' +'+gain+(gain<project.amount?'（'+(gain===0?'已達':'達到')+'上限 6）':'');
      }
      return '你繁榮 +'+(bonus?3:2)+' · '+effect+(bonus?' · 地主繁榮 +1':'');
    }
    diceExplanation(state) {
      if (!state.rolled) return '每輪先手擲一次，決定額外補給與輪末事件；骰點不是設施編號。';
      const E=this.engine, key=['m','m','t','t','b','b'][state.dice-1];
      return '骰出 '+state.dice+'：各國'+E.RESOURCES[key]+' +1；輪末事件為「'+E.EVENTS[state.event].name+'」。';
    }
  }
  const api={GameActionDispatcher,TradeDraft,AllocationDraft,TurnPresenter};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  else root.ISLAND_GAMEPLAY=api;
})(typeof window!=='undefined'?window:globalThis);
