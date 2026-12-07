(function (root) {
  'use strict';

  // Geographic presentation only. The engine owns all six legal destinations;
  // BoardScene never creates an additional interaction or changes a rule.
  const COUNTRIES = Object.freeze([
    Object.freeze({id:'civil', name:'海港國', specialty:'物資', landscape:'港灣與農田'}),
    Object.freeze({id:'engineer', name:'工業國', specialty:'技術', landscape:'山脊與工業區'}),
    Object.freeze({id:'partner', name:'商業國', specialty:'預算', landscape:'市集與交通網'})
  ]);
  const PRACTICE_TERRAIN = Object.freeze(['grove', 'field', 'meadow', 'grove', 'field', 'meadow', 'meadow', 'field', 'grove', 'grove', 'meadow', 'field']);

  class BoardScene {
    constructor(countries = COUNTRIES) {
      this.countries = countries;
    }

    createPractice(h) {
      return h('div', {class:'terrain-map', role:'img', 'aria-label':'六角地形組成的三座群島，六個功能區共用此棋盤'},
        h('div', {class:'sea-marks', 'aria-hidden':true}),
        h('div', {class:'terrain-tiles', 'aria-hidden':true}, PRACTICE_TERRAIN.map((kind, i) =>
          h('span', {class:'terrain-tile terrain-' + (i + 1) + ' terrain-' + kind}, h('span', {class:'terrain-face'}, h('i', {class:'terrain-pattern'}))))));
    }

    createCountry(h, country) {
      return h('div', {class:'v3-island v5-country', 'data-country':country.id, 'aria-hidden':true},
        h('img', {class:'v4-country-scenery v5-country-scenery', src:'./assets/country-' + country.id + '.svg', alt:'', draggable:false}),
        h('span', {class:'v3-country-label v5-country-badge'},
          h('img', {class:'country-flag', src:'./assets/flag-' + country.id + '.svg', alt:'', draggable:false}),
          h('strong', {}, country.name)));
    }

    createCompetitive(h, options = {}) {
      const label = this.countries.map(country => country.name + '：' + country.landscape).join('；');
      return h('div', {class:'v3-terrain v5-archipelago' + (options.preview ? ' v5-preview-board' : ''), role:'img', 'aria-label':label + '。三個虛構國家，各有兩個設施。'},
        h('div', {class:'v3-sea-lanes', 'aria-hidden':true}, h('i', {class:'v3-sea-lane'}), h('i', {class:'v3-sea-lane'})),
        this.countries.map(country => this.createCountry(h, country)));
    }
  }

  const scene = new BoardScene();
  root.ISLAND_BOARD = {
    BoardScene,
    countries:COUNTRIES,
    create:h => scene.createPractice(h),
    createV3:(h, options) => scene.createCompetitive(h, options),
    createPreview:h => scene.createCompetitive(h, {preview:true})
  };
})(typeof window !== 'undefined' ? window : globalThis);
