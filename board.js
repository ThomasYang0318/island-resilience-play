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
  // Three equally sized, fictional countries. Named HTML buttons above this
  // decorative layer provide the complete operation and accessible labels.
  // Keep the old plane available for the isolated practice board.
  function createV3(h) {
    return h('div', {class:'v3-terrain', role:'img', 'aria-label':'海港國、工業國、商業國，由左至右的三座等大虛構島嶼'},
      h('div', {class:'v3-sea-lanes', 'aria-hidden':true}, h('i', {class:'v3-sea-lane'}), h('i', {class:'v3-sea-lane'})),
      ['civil','engineer','partner'].map((id, index) => h('div', {class:'v3-island', 'data-country':id, 'aria-hidden':true},
        h('div', {class:'v3-island-ground'}, h('i', {class:'v3-island-field'}), h('i', {class:'v3-island-forest'})),
        h('img', {class:'v4-country-scenery', src:'./assets/country-' + id + '.svg', alt:'', draggable:false, style:'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;'}),
        h('span', {class:'v3-country-label'}, ['海港國','工業國','商業國'][index]))));
  }
  root.ISLAND_BOARD = {create,createV3};
})(typeof window !== 'undefined' ? window : globalThis);
