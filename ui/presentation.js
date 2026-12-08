/* Presentation objects own DOM and visual transitions, never game rules. */
(function (root) {
  'use strict';
  const ASSET = './assets/cards/';
  const EFFECTS = { supply:'民生 +2', repair:'通訊 +2', verify:'信任 +2', cooperate:'下輪減傷', build:'行動折扣' };
  const SVG_CARDS = new Set(['overload','requisition','blackout']);
  const cardImage = id => ASSET + id + (SVG_CARDS.has(id) ? '.svg' : '.jpg');
  const RESOURCES = { m:'物資', t:'技術', b:'預算' };
  const PROP = { m:'crate', t:'tools', b:'coins' };
  function fanPosition(index, count) {
    const offset = index - (count - 1) / 2;
    return { angle: Math.max(-8, Math.min(8, offset * 1.2)), lift: Math.min(3, Math.abs(offset)) };
  }
  class CardView {
    constructor({h, costTokens, piece}) { this.h=h; this.costTokens=costTokens; this.piece=piece; }
    render(project, {holdings, onSelect, onKnowledge, knowledgeId, index=0, count=1, busy=false, detail=false}={}) {
      const h=this.h, position=fanPosition(index,count);
      const cardId='play-card-'+project.id+'-'+index;
      const letters=Array.from(project.name);
      const title=letters.length===4&&letters.every(char=>/[\u3400-\u9fff]/.test(char))
        ? [h('span',{class:'v8-card-name-line'},letters.slice(0,2).join('')),h('span',{class:'v8-card-name-line'},letters.slice(2).join(''))]
        : project.name;
      const missing=holdings && Object.keys(project.cost).some(k=>holdings[k]<project.cost[k]);
      const attrs={class:'play-card v5-card v6-card v7-card v8-card-main'+(project.sideEffectText?' has-side-effect':'')+(detail?' v5-card--detail':'')+(missing?' is-unavailable':''),'data-project':project.id};
      if(onSelect) Object.assign(attrs,{id:cardId,type:'button',disabled:busy,'data-hand-index':index,'data-draggable':String(!busy),'aria-label':project.name+'，'+Object.entries(project.cost).map(([key,n])=>RESOURCES[key]+n).join('、')+'，'+(project.shortEffect||EFFECTS[project.id]||project.effect)+(project.sideEffectText?'，代價：'+project.sideEffectText:'')+(missing?'，資源不足，點選查看':'，拖到亮起的位置，或點選查看與出牌'),onclick:()=>onSelect(project.id,index)});
      const card = h(onSelect?'button':'article',attrs,
        h('strong',{class:'card-title'},title),
        h('span',{class:'card-cost'},this.costTokens(project.cost,holdings)),
        h('span',{class:'card-photo'},h('img',{src:cardImage(project.id),alt:'',draggable:false})),
        h('span',{class:'play-card-effect'},project.shortEffect||EFFECTS[project.id]||project.effect),
        project.sideEffectText&&h('span',{class:'v7-card-side-effect'},project.sideEffectText));
      if(!detail) { card.style.setProperty('--fan-angle',position.angle+'deg'); card.style.setProperty('--fan-drop',position.lift+'px'); card.style.setProperty('--card-order',String(index)); }
      const knowledge=onKnowledge&&h('button',{class:'v8-card-knowledge',id:knowledgeId||(detail?'card-detail-'+project.id+'-'+index:cardId)+'-knowledge',type:'button','aria-label':project.name+'的小知識',title:'小知識',disabled:busy,onpointerdown:event=>event.stopPropagation?.(),onclick:event=>{event.stopPropagation?.();onKnowledge(project.id);}},h('span',{'aria-hidden':true},'i'));
      return h('div',{class:'v8-card-object'+(detail?' v8-card-object--detail':'')+(onKnowledge?' has-knowledge':''),'data-project':project.id},card,knowledge);
    }
    detail(project,{holdings,targets=[],reason,onKnowledge,knowledgeId}={}) {
      const h=this.h;
      return h('div',{class:'v5-card-detail v6-card-detail'},this.render(project,{holdings,detail:true,onKnowledge,knowledgeId}),
        h('div',{class:'v5-card-explanation'},h('p',{class:'v5-card-rule'},project.effect),
          h('strong',{},'可以放在哪裡'),
          h('ul',{class:'v5-target-list'},targets.map(target=>h('li',{},h('span',{},target.name||target),target.country&&h('small',{},target.country)))),
          h('p',{class:'small'},'拖到亮起的設施，或點選位置。確認後才扣資源並交棒。'),
          reason&&h('p',{class:'trade-feedback',role:'status'},reason)));
    }
  }
  class HandView {
    constructor(deps) { this.h=deps.h; this.cardView=new CardView(deps); }
    render({cards=[],projects=[],holdings,heading='你的手牌',deckCount=0,busy=false,onSelect,onKnowledge}) {
      const h=this.h;
      const strip=h('div',{class:'v5-hand-scroll',tabindex:0,'aria-label':'你的正面手牌，最多五張：橫向滑動或用前後按鈕找牌，按住卡牌拖曳，也可以點牌查看'},
        h('div',{class:'play-cards v5-hand-fan v7-hand-row','data-count':cards.length},cards.map((id,index)=>{
          const project=projects.find(p=>p.id===id);
          return project&&h('div',{class:'v6-hand-slot'},this.cardView.render(project,{holdings,onSelect,onKnowledge,index,count:cards.length,busy}));
        })));
      const move=direction=>strip.scrollBy({left:direction*Math.max(80,strip.clientWidth*.8),behavior:root.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      const previous=h('button',{class:'v6-hand-page',type:'button','aria-label':'查看前面的手牌',onclick:()=>move(-1)},'前');
      const next=h('button',{class:'v6-hand-page',type:'button','aria-label':'查看後面的手牌',onclick:()=>move(1)},'後');
      const update=()=>{ previous.disabled=strip.scrollLeft<=1; next.disabled=strip.scrollLeft+strip.clientWidth>=strip.scrollWidth-1; };
      strip.addEventListener?.('scroll',update,{passive:true});
      root.requestAnimationFrame?.(()=>{
        if(!strip.isConnected) return;
        update();
        if(root.ResizeObserver) {
          const observer=new root.ResizeObserver(()=>{ if(!strip.isConnected) observer.disconnect(); else update(); });
          observer.observe(strip);
        }
      });
      return h('section',{class:'play-hand v5-hand','aria-labelledby':'hand-title'},
        h('div',{class:'play-hand-heading'},h('h2',{id:'hand-title'},heading),
          h('span',{class:'v5-deck v7-hand-count','data-deck':'true','aria-label':'手牌'+cards.length+'張，上限5張；牌庫剩餘'+deckCount+'張'},h('small',{},cards.length+' / 5 張 · 牌庫 '+deckCount)),h('span',{class:'v6-hand-pager','aria-label':'切換手牌'},previous,next)),
        strip,
        !cards.length&&h('p',{class:'v5-empty-hand'},'手牌用完了。下輪會補牌，也可以先交換或略過。'));
    }
  }

  class HomeView {
    constructor({h,board,piece}) { this.h=h; this.board=board; this.piece=piece; }
    render({modeButtons,options,secondary,resume,error}) {
      const h=this.h;
      const board=this.board?.createPreview?this.board.createPreview(h):this.board?.createV3?.(h,{preview:true});
      return h('div',{class:'shell page mode-screen v5-home'},
        h('section',{class:'v5-home-intro'},h('h1',{},'島嶼韌性'),h('p',{class:'v5-home-lead'},'讓自己的國家繁榮，也讓彼此撐過危機。'),
          h('p',{class:'v5-home-description'},'三國交換資源，用手中的策略牌守住民生、通訊與信任。'),
          h('div',{class:'mode-grid','aria-label':'遊戲模式'},modeButtons),
          h('p',{class:'v5-home-caption'},'單人立即開始，與兩位電腦玩家同桌。'),
          options,error,resume,
          h('div',{class:'setup-actions home-secondary'},secondary)),
        h('div',{class:'v5-home-scene','aria-hidden':true},h('div',{class:'v5-home-board'},board),
          h('div',{class:'v5-home-cards'},['supply','repair','cooperate'].map((id,index)=>h('div',{class:'v5-home-card','data-project':id,'data-cover-index':index},h('strong',{},['配送','維修','合作'][index]),h('img',{src:ASSET+id+'.jpg',alt:'',draggable:false}),h('span',{},EFFECTS[id]))))),
        h('ol',{class:'v5-home-rules','aria-label':'每輪玩法'},h('li',{},this.piece?.('crate'),h('span',{},h('strong',{},'公開危機'),h('small',{},'擲骰決定影響強度'))),h('li',{},this.piece?.('pact'),h('span',{},h('strong',{},'交換資源'),h('small',{},'提出雙方同意的條件'))),h('li',{},this.piece?.('harbor'),h('span',{},h('strong',{},'出牌建設'),h('small',{},'每回合選一張策略')))));
    }
  }
  /* Polling can repaint the game several times. Motion is keyed to confirmed
     changes and rendered in an independent layer, so a repaint cannot replay it. */
  class MotionController {
    constructor({document,engine}) { this.document=document; this.engine=engine; this.seen=new Set(); this.queue=[]; this.sessionKey=null; this.layer=null; }
    reset(key) { this.sessionKey=key; this.seen.clear(); this.queue=[]; this.layer?.remove(); this.layer=null; }
    rect(node) { if(!node) return null; const r=node.getBoundingClientRect(); return {left:r.left,top:r.top,width:r.width,height:r.height}; }
    capture(before,after,{owner,sessionKey='local'}={}) {
      if(!after?.cardMode) return;
      if(this.sessionKey!==sessionKey) this.reset(sessionKey);
      const index=this.engine.ROLES.findIndex(r=>r.id===owner);
      if(index<0) return;
      const oldHand=before?.hands?.[index]||[], nextHand=after.hands?.[index]||[];
      const oldCounts={}; oldHand.forEach(id=>oldCounts[id]=(oldCounts[id]||0)+1);
      const additions=[];
      nextHand.forEach((id,at)=>{if(oldCounts[id]) oldCounts[id]--;else additions.push({project:id,index:at});});
      const placed=(after.placements||[]).slice(before?.placements?.length||0);
      if(!before) return; // Opening/reconnecting displays the current hand without pretending it was drawn now.
      const prefix=sessionKey+':'+after.round+':'+(after.placements?.length||0)+':'+(after.deckCount??after.deck?.length??0);
      additions.forEach((item,order)=>{
        const key=prefix+':draw:'+item.index+':'+item.project;
        if(this.seen.has(key)) return; this.seen.add(key);
        this.queue.push({...item,type:'draw',delay:order*120,from:this.rect(this.document.querySelector('[data-deck]'))});
      });
      placed.filter(p=>p.actor===owner).forEach((placement,order)=>{
        const key=prefix+':play:'+order+':'+placement.project+':'+placement.zone;
        if(this.seen.has(key)) return; this.seen.add(key);
        this.queue.push({type:'play',project:placement.project,zone:placement.zone,from:this.rect(this.document.querySelector('.v5-card[data-project="'+placement.project+'"]'))});
      });
      if(this.seen.size>200) this.seen=new Set(Array.from(this.seen).slice(-100));
    }
    flush(scope) {
      if(!this.queue.length) return;
      const queue=this.queue.splice(0);
      if(root.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      const document=this.document;
      if(!this.layer?.isConnected) { this.layer=document.createElement('div');this.layer.className='v5-motion-layer';this.layer.setAttribute('aria-hidden','true');document.body.append(this.layer); }
      queue.forEach(item=>{
        const target=item.type==='draw'?scope.querySelector('[data-hand-index="'+item.index+'"]'):scope.querySelector('.map-slot[data-zone="'+item.zone+'"]');
        const to=this.rect(target), fallback=this.rect(scope.querySelector('.play-command'));
        if(!to||!fallback) return;
        const from=item.from||{left:fallback.left+fallback.width/2-40,top:fallback.top,width:80,height:112};
        const card=document.createElement('div');card.className='v5-moving-card';
        const image=document.createElement('img'); image.src=cardImage(item.project);image.alt='';card.append(image);this.layer.append(card);
        const width=item.type==='draw'?Math.max(64,Math.min(112,to.width)):90,height=width*88/63;
        Object.assign(card.style,{left:from.left+'px',top:from.top+'px',width:width+'px',height:height+'px'});
        if(typeof card.animate!=='function') {card.remove();return;}
        const dx=to.left+to.width/2-from.left-width/2,dy=to.top+to.height/2-from.top-height/2;
        const animation=card.animate([{transform:'translate(0,0) rotate('+(item.type==='draw'?22:-5)+'deg) scale(.75)',opacity:0},{offset:.15,opacity:1},{offset:.8,opacity:1},{transform:'translate('+dx+'px,'+dy+'px) rotate(0deg) scale('+(item.type==='draw'?1:.55)+')',opacity:item.type==='draw'?1:0}],{duration:item.type==='draw'?540:620,delay:item.delay||0,easing:'cubic-bezier(.2,.75,.25,1)',fill:'both'});
        animation.onfinish=()=>{card.remove();if(item.type==='play'&&target.isConnected){target.classList.add('v5-placement-received');setTimeout(()=>target.classList.remove('v5-placement-received'),500);}};
        animation.oncancel=()=>card.remove();
      });
    }
    destroy() { this.reset(null); }
  }
  root.ISLAND_UI={CardView,HandView,HomeView,MotionController,fanPosition,cardImage};
})(typeof window!=='undefined'?window:globalThis);
