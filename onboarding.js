(function (root) {
  'use strict';

  // This guide has no engine, network or storage dependency. Opening, skipping
  // and replaying it can never spend resources or reset an ongoing match.
  const lessons = Object.freeze([
    Object.freeze({ title: '擲骰，就會補給和抽牌', text: '每輪先手點中央骰子，三國一起獲得補給、各抽 1 張牌，再依事件準備本輪行動。', note: '起手 3 張，手牌最多 7 張。電腦先手會自動擲骰；輪到你時，從下方手牌選擇。', scene: 'dice' }),
    Object.freeze({ title: '手上有什麼，就能做什麼', text: '點手牌放大，查看效果與成本。選版圖亮起的位置，確認後才扣資源；出牌後會自動交棒。', note: '每國每輪最多出 1 張。沒有合適的牌，可以先交換資源或略過回合；未出的牌留在手上。', scene: 'place' }),
    Object.freeze({ title: '自己報價，對方決定', text: '每回合可選擇提出 1 次交換：設定交出與想要的資源、數量。對方只能接受或拒絕，雙方同意後才交換；拒絕不扣資源。', note: '看不到對方庫存和手牌。公平不一定是 1 換 1；條件要清楚，雙方也都有拒絕的權利。', scene: 'trade' }),
    Object.freeze({ title: '一起守住，再比分數', text: '三國共用民生、通訊與信任。每輪事件結算，任何一項降到 0，三國都輸；六輪後都至少 2，繁榮最高者獲勝。', note: '完成項目獲得 2 繁榮。本輪先成交，再到交易對象的國家完成項目，雙方各加 1 分。', scene: 'countries' })
  ]);

  function mount({ h, onExit, returnLabel = '開始遊玩', liveRoom = false }) {
    if (typeof h !== 'function' || typeof onExit !== 'function') throw new TypeError('教學需要畫面與離開處理器。');
    let index = 0, closed = false;
    const host = h('section', { class: 'onboarding-surface', 'aria-labelledby': 'onboarding-title' });
    const button = (label, id, fn, primary = false, disabled = false) => h('button', {
      id, type: 'button', class: 'onboarding-button' + (primary ? ' primary' : ''), disabled, onclick: fn
    }, label);
    function leave(completed) {
      if (closed) return;
      closed = true;
      onExit(completed);
    }
    function step(next) {
      if (closed || next < 0 || next >= lessons.length) return;
      index = next;
      draw();
      host.querySelector('#onboarding-title')?.focus({ preventScroll: true });
    }
    function scene(kind) {
      const label = (text, cls = '') => h('span', { class: 'onboarding-token ' + cls }, text);
      if (kind === 'countries') return h('div', { class: 'onboarding-scene onboarding-countries', 'aria-label': '三個國家，各自發展，也共享服務' },
        label('海港國', 'country own'), label('工業國', 'country'), label('商業國', 'country'),
        h('span', { class: 'onboarding-shared' }, '共享民生、通訊與信任'));
      if (kind === 'dice') return h('div', { class: 'onboarding-scene onboarding-flow', 'aria-label': '中央擲骰，獲得補給並從牌庫抽一張到手牌' },
        h('span', { class: 'onboarding-die', 'aria-hidden': 'true' }, [0, 2, 4, 6, 8].map(n => h('i', { class: 'pip pip-' + n }))),
        h('span', { class: 'onboarding-deck' }, label('牌庫', 'mini-card')), label('抽 1 張', 'mini-card'), h('small', { class: 'onboarding-shared' }, '補給、抽牌後，再選行動'));
      if (kind === 'trade') return h('div', { class: 'onboarding-scene onboarding-trade', 'aria-label': '交易示例：提出二物資換一技術，對方接受或拒絕' },
        label('交出 2 物資'), h('span', { class: 'onboarding-exchange', 'aria-hidden': 'true' }, '⇄'), label('取得 1 技術'),
        h('small', {}, '對方接受 / 拒絕；不公開庫存'));
      return h('div', { class: 'onboarding-scene onboarding-flow', 'aria-label': '點手牌看成本與效果，選位置，確認出牌後自動交棒' },
        h('span', { class: 'onboarding-example-card' }, h('strong', {}, '配送'), h('span', { class: 'onboarding-example-art', 'aria-hidden': 'true' }, '▧'), h('span', {}, '民生 +2'), h('small', {}, '物資 2・預算 2')), h('span', { class: 'onboarding-card-steps' }, label('點牌看詳情'), label('選位置', 'mini-location'), label('出牌並交棒')));
    }
    function draw() {
      const lesson = lessons[index];
      host.setAttribute('data-step', String(index));
      host.replaceChildren(
        h('header', { class: 'onboarding-top' },
          h('span', { class: 'onboarding-progress' }, '玩法教學 ' + (index + 1) + ' / ' + lessons.length),
          button('跳過教學', 'onboarding-skip', () => leave(false))),
        h('div', { class: 'onboarding-body' }, scene(lesson.scene),
          h('div', { class: 'onboarding-copy' },
            h('h2', { id: 'onboarding-title', tabindex: -1 }, lesson.title),
            h('p', {}, lesson.text), h('p', { class: 'onboarding-note' }, lesson.note),
            liveRoom && h('p', { class: 'onboarding-live', role: 'status' }, '連線對局仍在進行。'))),
        h('footer', { class: 'onboarding-actions' },
          button('上一步', 'onboarding-back', () => step(index - 1), false, index === 0),
          button(index === lessons.length - 1 ? returnLabel : '下一步', 'onboarding-next',
            () => index === lessons.length - 1 ? leave(true) : step(index + 1), true))
      );
    }
    draw();
    return host;
  }

  const api = { mount, lessons };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ISLAND_ONBOARDING = api;
})(typeof window !== 'undefined' ? window : globalThis);
