(function (root) {
  'use strict';

  // A presentation-only guide. It owns its step and DOM, never a match, a room,
  // credentials or persistent storage. Closing it only invokes onExit once.
  const lessons = Object.freeze([
    Object.freeze({ title: '先決定你的起始資源', text: '把 9 點分配給物資、技術、預算，每種至少 1 點。也可以保留 3、3、3，直接開始。', note: '這是你自己的資源；民生、通訊、信任由三國共用。每輪先領本國特產 +2、補 1 張牌，再面對公開的危機。', scene: 'allocation' }),
    Object.freeze({ title: '骰子只決定危機強度', text: '先看本輪危機，再按住骰子，拉動後放開；也能點「擲骰」。1、2 是輕微；3、4 是一般；5、6 是嚴重。', note: '補給與抽牌已先完成，骰子不再增加資源。點數不是移動步數，也不是地點編號。事件損失等三國都完成後才結算；骰面機率是虛構遊戲設定。', scene: 'dice' }),
    Object.freeze({ title: '卡牌是行動，六個點是地點', text: '例如「配送」可放港口、城鎮或轉運站，讓三國共用的民生 +2，上限 6。拿起卡牌時，能使用的設施會亮起。', note: '你也能到外國出牌。超載供電恢復通訊較多，但該站下輪優惠暫停；優先徵用會降低信任。停電與優惠暫停都不會禁止整個設施的行動，出牌前先看副作用。', scene: 'relation' }),
    Object.freeze({ title: '一排正面手牌，選一張出牌', text: '拖動手牌到亮起的地點，放開後確認。也能點手牌看詳情，再點地點。確認後才扣資源，然後自動交棒。', note: '起手 3 張，手牌最多 5 張，始終顯示正面；可左右滑動。滿手時可換掉舊牌，或保留原本 5 張。拖到其他位置就收回，不扣資源。每國每輪最多出 1 張。', scene: 'place' }),
    Object.freeze({ title: '一次提案，也能還價一次', text: '每回合可提出 1 次交換：設定交出和想要的種類、數量。對方可接受、拒絕或還價一次；雙方同意並能履行才交換，拒絕不扣資源。', note: '看不到對方庫存和手牌。公平不一定是 1 換 1；交易要在出牌之前。還能提出交易就不會被自動略過；交易機會用完又無牌可出，才會倒數交棒。', scene: 'trade' }),
    Object.freeze({ title: '共同守住，再比分數', text: '三國完成後自動結算，3 秒倒數可暫停。民生、通訊、信任任一項降到 0，三國都輸；六輪後都至少 2，繁榮最高者獲勝。', note: '有效行動獲得 1 繁榮；協助完成有效行動，每人每輪最多額外 +1。滿值修復、單純成交不加分。建設提供有限折扣，合作提供減災，都不再持續增加補給。', scene: 'countries' })
  ]);

  class OnboardingGuide {
    constructor({ h, onExit, onKnowledge, returnLabel = '開始遊玩', liveRoom = false }) {
      if (typeof h !== 'function' || typeof onExit !== 'function') throw new TypeError('教學需要畫面與離開處理器。');
      this.h = h;
      this.onExit = onExit;
      this.onKnowledge = onKnowledge;
      this.returnLabel = returnLabel;
      this.liveRoom = liveRoom;
      this.index = 0;
      this.closed = false;
      this.host = h('section', { class: 'onboarding-surface', 'aria-labelledby': 'onboarding-title' });
      this.draw();
    }

    button(label, id, fn, primary = false, disabled = false) {
      return this.h('button', { id, type: 'button', class: 'onboarding-button' + (primary ? ' primary' : ''), disabled, onclick: fn }, label);
    }

    leave(completed) {
      if (this.closed) return;
      this.closed = true;
      this.onExit(completed);
    }

    step(next) {
      if (this.closed || next < 0 || next >= lessons.length) return;
      this.index = next;
      this.draw();
      this.host.querySelector('#onboarding-title')?.focus({ preventScroll: true });
    }

    scene(kind) {
      const h = this.h;
      const label = (text, cls = '') => h('span', { class: 'onboarding-token ' + cls }, text);
      // Reuse the production card and rules: no parallel card template, path or cost.
      const card = () => {
        const project = root.ISLAND_ENGINE.projects({cardMode:true}).find(p => p.id === 'supply');
        const names = {m:'物資', t:'技術', b:'預算'};
        const view = new root.ISLAND_UI.CardView({h,
          costTokens: cost => Object.entries(cost).map(([key,n]) => h('span', {}, names[key] + ' ' + n))});
        return h('div', {class:'onboarding-card-preview'}, view.render(project, {detail:true,onKnowledge:this.onKnowledge,knowledgeId:'onboarding-card-'+this.index+'-'+project.id+'-knowledge'}));
      };
      if (kind === 'allocation') return h('div', { class: 'onboarding-scene onboarding-allocation', 'aria-label': '物資、技術、預算各三點，共九點' },
        ['物資', '技術', '預算'].map(name => h('span', { class: 'onboarding-resource' }, h('span', {}, name), h('strong', {}, '3'))),
        h('small', { class: 'onboarding-shared' }, '共 9 點，可自由調整'));
      if (kind === 'countries') return h('div', { class: 'onboarding-scene onboarding-countries', 'aria-label': '三個國家，各自發展，也共享服務' },
        label('海港國', 'country own'), label('工業國', 'country'), label('商業國', 'country'),
        h('span', { class: 'onboarding-shared' }, '共同服務維持，才比較繁榮'));
      if (kind === 'dice') return h('div', { class: 'onboarding-scene onboarding-dice-scene', 'aria-label': '已公開區域停電；骰出三點表示一般強度，補給與抽牌已在擲骰前完成' },
        h('span', { class: 'onboarding-die', 'aria-hidden': 'true' }, [0, 4, 8].map(n => h('i', { class: 'pip pip-' + n }))),
        h('span', { class: 'onboarding-dice-result' }, label('一般強度'), h('small', {}, '1／2 輕微 · 3／4 一般 · 5／6 嚴重')),
        h('small', { class: 'onboarding-shared' }, '範例：已知「區域停電」，骰出 3 決定程度'));
      if (kind === 'trade') return h('div', { class: 'onboarding-scene onboarding-trade', 'aria-label': '交易示例：提出二物資換一技術，對方可接受、拒絕或還價一次' },
        label('交出 2 物資'), h('span', { class: 'onboarding-exchange', 'aria-hidden': 'true' }, '⇄'), label('取得 1 技術'),
        h('small', {}, '接受 / 拒絕 / 還價一次；不公開庫存'));
      if (kind === 'relation') return h('div', { class: 'onboarding-scene onboarding-relation', 'aria-label': '配送卡可在海港國的港口執行，讓共同民生加二' },
        card(), h('span', { class: 'onboarding-example-site' }, h('small', {}, '海港國'), h('strong', {}, '港口'), label('可放配送', 'mini-location')),
        h('small', { class: 'onboarding-shared' }, '地點決定在哪裡做；牌決定做什麼'));
      return h('div', { class: 'onboarding-scene onboarding-flow', 'aria-label': '拖手牌到亮起地點，放開並確認出牌；拖到其他位置可取消' },
        card(), h('span', { class: 'onboarding-card-steps' }, label('拿起手牌'), label('拖到亮起地點', 'mini-location'), label('放開並確認')));
    }

    draw() {
      const h = this.h;
      const lesson = lessons[this.index];
      this.host.setAttribute('data-step', String(this.index));
      this.host.replaceChildren(
        h('header', { class: 'onboarding-top' },
          h('span', { class: 'onboarding-progress' }, '玩法教學 ' + (this.index + 1) + ' / ' + lessons.length),
          this.button('跳過教學', 'onboarding-skip', () => this.leave(false))),
        h('div', { class: 'onboarding-body' }, this.scene(lesson.scene),
          h('div', { class: 'onboarding-copy' },
            h('h2', { id: 'onboarding-title', tabindex: -1 }, lesson.title),
            h('p', {}, lesson.text), h('p', { class: 'onboarding-note' }, lesson.note),
            this.liveRoom && h('p', { class: 'onboarding-live', role: 'status' }, '連線對局仍在進行。'))),
        h('footer', { class: 'onboarding-actions' },
          this.button('上一步', 'onboarding-back', () => this.step(this.index - 1), false, this.index === 0),
          this.button(this.index === lessons.length - 1 ? this.returnLabel : '下一步', 'onboarding-next',
            () => this.index === lessons.length - 1 ? this.leave(true) : this.step(this.index + 1), true))
      );
    }
  }

  const api = { mount: options => new OnboardingGuide(options).host, lessons, OnboardingGuide };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ISLAND_ONBOARDING = api;
})(typeof window !== 'undefined' ? window : globalThis);
