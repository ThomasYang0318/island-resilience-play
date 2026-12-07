(function (root) {
  'use strict';
  // A layout diagram, not a second game grid: only the six existing map slots
  // are interactive. CSS shares their 1000 × 440 coordinate plane.
  const kinds = ['grove', 'field', 'meadow', 'grove', 'field', 'meadow', 'meadow', 'field', 'grove', 'grove', 'meadow', 'field'];
  function create(h) {
    return h('div', {class:'terrain-map', role:'img', 'aria-label':'六角地形組成的三座群島，六個功能區共用此棋盤'},
      h('div', {class:'sea-marks', 'aria-hidden':true}),
      h('div', {class:'terrain-tiles', 'aria-hidden':true}, kinds.map((kind, i) =>
        h('span', {class:'terrain-tile terrain-' + (i + 1) + ' terrain-' + kind}, h('span', {class:'terrain-face'}, h('i', {class:'terrain-pattern'}))))));
  }
  root.ISLAND_BOARD = {create};
})(typeof window !== 'undefined' ? window : globalThis);
