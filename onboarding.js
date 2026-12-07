(function (root) {
  'use strict';

  // This guide has no engine, network or storage dependency. Opening, skipping
  // and replaying it can never spend resources or reset an ongoing match.
  const lessons = Object.freeze([
    Object.freeze({ title: '先擲骰，再做決定', text: '每輪由先手擲骰一次。三國都獲得補給，再查看本輪事件，決定資源怎麼用。', note: '單人由電腦操作另外兩國；輪到電腦先手時，它會擲骰。', scene: 'dice' }),
    Object.freeze({ title: '報價，也能改價', text: '資源不夠時，向另一國報價。對方可以接受、拒絕或改價；同意後才交換。', note: '公平不一定是 1 換 1。本輪先成交，再到對方國家完成項目，雙方各 +1 繁榮。', scene: 'trade' }),
    Object.freeze({ title: '點牌，再點位置', text: '先點行動牌，再點版圖上亮起的位置，確認後才扣資源。每國每輪一張牌，完成項目獲得 2 繁榮。', note: '手機橫放，用點按操作；電腦用滑鼠。完成後按「結束回合」。', scene: 'place' }),
    Object.freeze({ title: '先守住服務，再比分數', text: '每輪結算，任何共同服務降到 0，三國都輸。六輪後三項都至少 2，才由繁榮最高的國家獲勝，可並列。', note: '不要只顧自己。民生、通訊與信任，需要三國一起維持。', scene: 'countries' })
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
      if (kind === 'dice') return h('div', { class: 'onboarding-scene onboarding-flow', 'aria-label': '擲骰、查看事件、決定行動' },
        h('span', { class: 'onboarding-die', 'aria-hidden': 'true' }, [0, 2, 4, 6, 8].map(n => h('i', { class: 'pip pip-' + n }))),
        label('查看事件'), label('決定行動'));
      if (kind === 'trade') return h('div', { class: 'onboarding-scene onboarding-trade', 'aria-label': '交易示例：交出二物資，取得一技術，比例可以議價' },
        label('交出 2 物資'), h('span', { class: 'onboarding-exchange', 'aria-hidden': 'true' }, '⇄'), label('取得 1 技術'),
        h('small', {}, '示例價格，可重新議價'));
      return h('div', { class: 'onboarding-scene onboarding-flow', 'aria-label': '選牌、選位置、確認放置' },
        label('1 選牌', 'mini-card'), label('2 選位置', 'mini-location'), label('3 確認'));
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
