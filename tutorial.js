(function (root) {
  'use strict';
  const E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.ISLAND_ENGINE;
  const steps = ['資源', '交換', '選牌', '選位置', '換人', '結算'];
  const stages = { resources: 0, exchange: 1, pending: 1, card: 2, map: 3, placed: 4, others: 4, settle: 5, done: 5 };
  function create() { return { game: E.newGame('classroom'), stage: 'resources', to: 'partner', give: null, want: null, qty: 1, zone: null }; }
  function exchangeReason(s) {
    if (s.to !== 'partner') return '先選預算組。';
    if (s.give !== 'm') return '預算組已選，先點交出「物資」。';
    if (s.want !== 'b') return '再點取得「預算」。';
    if (s.qty !== 2) return '把交出物資調成 2，取得預算固定 1。';
    return '';
  }
  function advance(s, a) {
    const n = { ...s };
    const requireStage = expected => { if (s.stage !== expected) throw new Error('請先完成目前這一步。'); };
    switch (a.type) {
      case 'exchange': requireStage('resources'); n.stage = 'exchange'; break;
      case 'partner': requireStage('exchange'); if (a.value !== 'partner') throw new Error('這次先和預算組練習。'); n.to = a.value; break;
      case 'give': case 'want':
        requireStage('exchange');
        if (!Object.hasOwn(E.RESOURCES, a.value)) throw new Error('請選擇一種資源。');
        n[a.type] = a.value; break;
      case 'quantity': requireStage('exchange'); if (!Number.isInteger(a.value) || a.value < 1 || a.value > 4) throw new Error('數量為 1–4。'); n.qty = a.value; break;
      case 'offer':
        requireStage('exchange');
        if (exchangeReason(s)) throw new Error(exchangeReason(s));
        n.game = E.offer(s.game, { from:'civil', to:s.to, giveKey:s.give, giveQty:s.qty, wantKey:s.want, wantQty:1 }); n.stage = 'pending'; break;
      case 'reply': requireStage('pending'); n.game = E.accept(s.game, s.game.pending.id); n.stage = 'card'; break;
      case 'card': requireStage('card'); n.stage = 'map'; break;
      case 'zone': requireStage('map'); {
        const reason = E.placementReason(s.game, 'civil', 'supply', a.value, 0);
        if (reason) throw new Error(reason); n.zone = a.value; break;
      }
      case 'place': requireStage('map'); n.game = E.placeProject(s.game, 'civil', 'supply', s.zone, 0); n.stage = 'placed'; break;
      case 'endTurn': requireStage('placed'); n.game = E.endTurn(s.game, 'civil', 0); n.stage = 'others'; break;
      case 'others':
        requireStage('others');
        n.game = E.endTurn(E.placeProject(s.game, 'engineer', 'repair', 'south', 0), 'engineer', 0);
        n.game = E.endTurn(E.placeProject(n.game, 'partner', 'verify', 'city', 0), 'partner', 0); n.stage = 'settle'; break;
      case 'settle': requireStage('settle'); n.game = E.settle(s.game, 0); n.stage = 'done'; break;
      default: throw new Error('請使用教學中的操作。');
    }
    return n;
  }
  function mount({ h, piece, token, onExit, liveRoom = false, returnLabel = '返回選單' }) {
    let state = create(), error = '';
    const host = h('div', { class: 'game-surface tutorial-surface', 'aria-label': '獨立固定情境練習' });
    const button = (text, fn, cls = 'primary', disabled = false, id) => h('button', { type:'button', class:'button ' + cls, onclick:fn, disabled, id }, text);
    const icons = { supply:'ship', repair:'antenna', verify:'search', cooperate:'pact' };
    const names = { supply:'配送', repair:'維修', verify:'查證', cooperate:'合作' };
    const zoneIcons = { harbor:'harbor', city:'home', relay:'antenna', north:'support', south:'antenna', route:'transfer' };
    const shortZone = { harbor:'港口', city:'城鎮', relay:'主站', north:'支援', south:'副站', route:'轉運' };
    const metricIcons = ['home', 'signal', 'trust'];
    function act(action, focusId) {
      try {
        state = advance(state, action); error = '';
        root.ISLAND_AUDIO?.play(({give:'resource',want:'resource',quantity:'resource',card:'card',place:'supply',reply:'trade',settle:'event',endTurn:'turn',offer:'offer'})[action.type] || 'select');
      } catch (e) { error = e.message; }
      draw();
      const target = focusId && host.querySelector('#' + focusId);
      const focus = target && !target.disabled ? target : host.querySelector('.tutorial-tip');
      focus?.focus({ preventScroll: true });
      focus?.scrollIntoView({ block:'nearest', behavior:'instant' });
    }
    function instruction() {
      return {
        resources:'配送缺 1 預算，先交換。',
        exchange:exchangeReason(state)||'用 2 物資換 1 預算，按「提案」。',
        pending:'對方接受後，才會交換資源。',
        card:'成交！現在選「配送」。',
        map:state.zone?'確認才扣 2 物資、2 預算。':'選虛線框，再確認。',
        placed:'民生 +2，現在結束回合。',
        others:'其他兩組各放一張牌。',
        settle:'結算：民生 −3、信任 −1。',
        done:'練習完成，開始遊戲。'
      }[state.stage];
    }
    function exchange() {
      const submit=button('提案',()=>act({type:'offer'}),'primary',!!exchangeReason(state),'tutorial-offer');
      submit.setAttribute('aria-describedby','tutorial-instruction');
      return h('section', { class:'tutorial-exchange', 'aria-label':'練習交換' },
        h('div', {class:'tutorial-partner'}, h('strong',{},'對象'),
          button('預算組',()=>act({type:'partner',value:'partner'},'tutorial-partner'),'secondary'+(state.to?' selected':''),false,'tutorial-partner')),
        ['give','want'].map(side=>h('div',{class:'exchange-tray'},
          h('strong',{},side==='give'?'交出':'取得'),
          h('div',{class:'resource-choices'},Object.entries(E.RESOURCES).map(([key,label])=>h('button',{
            type:'button',id:'tutorial-'+side+'-'+key,class:'resource-choice'+(state[side]===key?' selected':''),
            'aria-label':(side==='give'?'交出':'取得')+label,'aria-pressed':state[side]===key,
            onclick:()=>act({type:side,value:key},'tutorial-'+side+'-'+key)
          },piece({m:'crate',t:'tools',b:'coins'}[key]),h('small',{},label)))),
          side==='give'?h('div',{class:'token-counter'},
            h('button',{id:'tutorial-quantity-minus',type:'button',class:'button secondary','aria-label':'交出數量減一',disabled:state.qty===1,onclick:()=>act({type:'quantity',value:state.qty-1},'tutorial-quantity-plus')},'−'),
            h('strong',{'aria-label':'交出數量 '+state.qty},state.qty),
            h('button',{id:'tutorial-quantity-plus',type:'button',class:'button secondary','aria-label':'交出數量加一',disabled:state.qty===4,onclick:()=>act({type:'quantity',value:state.qty+1},'tutorial-quantity-plus')},'+')):
            h('div',{class:'token-counter'},h('strong',{'aria-label':'取得數量 1'},'1')))),
        h('div',{class:'tutorial-trade-submit'},submit));
    }
    function map() {
      return h('section',{class:'map-stage','aria-label':'教學群島地圖'},
        h('div',{class:'world-board'},
          root.ISLAND_BOARD?.create(h) || h('img',{class:'board-map',src:'./board-map.svg',alt:'三座虛構島嶼與六個操作位置',draggable:false}),
          h('div',{class:'map-slots'},E.ZONES.map(z=>{
            const legal=state.stage==='map'&&!E.placementReason(state.game,'civil','supply',z.id,0);
            const placed=state.game.placements.filter(x=>x.zone===z.id);
            const selected=state.stage==='map'&&state.zone===z.id;
            return h('button',{
              type:'button',id:'tutorial-zone-'+z.id,class:'map-slot'+(legal?' legal':'')+(selected?' selected':'')+(placed.length?' occupied':''),
              disabled:!legal,'data-zone':z.id,'aria-label':z.name+(legal?'，可放置':'，本步不操作')+(placed.length?'，已有道具':''),
              'aria-pressed':selected,onclick:()=>act({type:'zone',value:z.id},'tutorial-place')
            },piece(zoneIcons[z.id],'site-piece'),
            h('span',{class:'slot-name'},shortZone[z.id]),
            legal&&h('span',{class:'landing-mark','aria-hidden':true},selected?'✓':'+'),
            placed.length?h('span',{class:'slot-pieces','aria-hidden':true},placed.map(x=>h('span',{class:'placed-piece current','data-role':x.actor},piece(icons[x.project])))):null);
          }))));
    }
    function event() {
      return h('section',{class:'play-event tutorial-event','aria-label':'練習資源與共同服務'},
        h('span',{class:'play-event-name'},h('strong',{},'航運延誤'),h('small',{},'結算：民生 −3、信任 −1')),
        h('span',{class:'play-services'},E.METRICS.map((name,i)=>h('span',{'aria-label':name+' '+state.game.metrics[i]},piece(metricIcons[i]),h('small',{},name),h('strong',{},state.game.metrics[i])))),
        h('span',{class:'tutorial-inventory','aria-label':'你的資源'},h('strong',{},'資源'),Object.keys(E.RESOURCES).map(key=>token(key,state.game.holdings[0][key]))));
    }
    function hand() {
      return h('section',{class:'play-hand','aria-labelledby':'tutorial-hand-title'},
        h('div',{class:'play-hand-heading'},h('h2',{id:'tutorial-hand-title'},'選一張牌'),h('small',{},'固定情境：先練習配送')),
        h('div',{class:'play-cards'},E.PROJECTS.map(pr=>h('button',{
          type:'button',id:'tutorial-'+pr.id,class:'play-card',disabled:pr.id!=='supply',
          'data-project':pr.id,'aria-label':pr.name+'，成本'+Object.entries(pr.cost).map(([k,q])=>q+E.RESOURCES[k]).join('、')+'，'+pr.effect+(pr.id!=='supply'?'，本步不操作':''),
          onclick:()=>act({type:'card'},'tutorial-zone-harbor')
        },h('span',{class:'play-card-identity'},piece(icons[pr.id]),h('strong',{},names[pr.id])),
        h('span',{class:'play-card-effect'},pr.id==='cooperate'?'下輪減災':E.METRICS[pr.metric]+' +2'),
        h('span',{class:'tokenline'},Object.entries(pr.cost).map(([k,q])=>token(k,q)))))));
    }
    function placement() {
      return h('section',{class:'placement-preview','aria-label':'練習放置資訊'},
        h('div',{class:'placement-content'},
          h('div',{class:'selected-kit'},piece('ship'),h('strong',{},'配送'),h('span',{class:'tokenline'},token('m',2),token('b',2))),
          h('p',{class:'card-detail-effect'},'本輪民生 +2'),
          h('p',{class:'place-target'},state.zone?'放在'+E.ZONES.find(z=>z.id===state.zone).name:'選虛線框或下方位置'),
          h('div',{class:'compact-targets','aria-label':'選擇練習放置區域'},E.ZONES.filter(z=>!E.placementReason(state.game,'civil','supply',z.id,0)).map(z=>h('button',{
            type:'button',class:'button secondary','aria-pressed':state.zone===z.id,onclick:()=>act({type:'zone',value:z.id},'tutorial-place')
          },shortZone[z.id])))),
        h('div',{class:'placement-actions'},button('確認放置',()=>act({type:'place'},'tutorial-end-turn'),'primary',!state.zone,'tutorial-place')));
    }
    function summary() {
      const summaries={
        resources:['ship','練習配送：2 物資、2 預算','此固定練習使用示範成本；缺的預算，可以向預算組交換。正式局以牌面成本為準。'],
        pending:['pact','等待預算組','教學夥伴會接受；實際遊戲也可能拒絕或改價。'],
        placed:['ship','配送完成','固定練習逐步確認；正式局出牌後會自動交棒。每國每輪最多出一張。'],
        others:['pawn','輪到其他人','技術組修通訊，預算組查證資訊。'],
        settle:['storm','扣除本輪事件損失','民生 6 − 3；通訊 6 − 0；信任 6 − 1。'],
        done:['pact','完成一輪練習','正式局共六輪：先固定補給與補牌，再擲骰決定已公開危機的強度；三國完成後自動結算，最後三項指標都要至少 2。']
      };
      const [icon,title,detail]=summaries[state.stage];
      return h('section',{class:'tutorial-summary'+(state.stage==='done'?' tutorial-result':'')},piece(icon),h('div',{},h('strong',{},title),h('p',{},detail)),
        state.stage==='done'&&h('div',{class:'tutorial-final-metrics'},E.METRICS.map((name,i)=>h('span',{},name+' '+state.game.metrics[i]))));
    }
    function draw() {
      const stage=state.stage, done=stage==='done';
      host.setAttribute('data-stage',stage);
      const topbar=h('header',{class:'play-topbar tutorial-topbar'},
        h('div',{class:'tutorial-heading'},h('span',{class:'play-round'},'教學 '+(stages[stage]+1)+' / 6'),h('h1',{},steps[stages[stage]])),
        h('div',{id:'tutorial-instruction',class:'tutorial-tip',tabindex:-1,role:'status','aria-live':'polite'},instruction(),liveRoom&&h('small',{},'連機仍在進行')),
        h('button',{type:'button',class:'play-menu',onclick:()=>onExit(done)},done?'完成':'離開'));
      let action=null;
      if(stage==='resources') action=button('交換',()=>act({type:'exchange'},'tutorial-give-m'),'primary',false,'tutorial-exchange');
      if(stage==='pending') action=button('查看回覆',()=>act({type:'reply'},'tutorial-supply'),'primary',false,'tutorial-reply');
      if(stage==='placed') action=button('結束回合',()=>act({type:'endTurn'}),'primary',false,'tutorial-end-turn');
      if(stage==='others') action=button('下一步',()=>act({type:'others'}),'primary',false,'tutorial-others');
      if(stage==='settle') action=button('結算本輪',()=>act({type:'settle'}),'primary',false,'tutorial-settle');
      if(done) action=button(returnLabel,()=>onExit(true),'primary',false,'tutorial-return');
      const body=stage==='exchange'?exchange():stage==='card'?hand():stage==='map'?placement():summary();
      host.replaceChildren(topbar,h('div',{class:'play-workspace'},
        h('section',{class:'play-board-area'},event(),map()),
        h('aside',{class:'play-command tutorial-command','aria-label':'練習操作'},
          h('div',{class:'play-command-body'},error&&h('p',{class:'room-error',role:'alert'},error),body),
          action&&h('div',{class:'play-actionbar'},action))));
      const partner=host.querySelector('#tutorial-partner');
      if(partner) partner.setAttribute('aria-pressed',String(!!state.to));
    }
    draw(); return host;
  }
  const api = {create, advance, mount};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ISLAND_TUTORIAL = api;
})(typeof window !== 'undefined' ? window : globalThis);
