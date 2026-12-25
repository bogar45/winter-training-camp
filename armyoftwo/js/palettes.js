'use strict';
/* The Army of Two: time-of-day palettes, indexed by S.mix: 0 afternoon, 1 golden hour, 2 dusk (the three rounds) and
   3 night (narrative N12, the epilogue's last world shot). Owner: W2 (land, light and sky); see aot/contracts.md.
   sky* colours feed the 2D fallback painter; glSky* colours are the eastern (sea-side) sky for the WebGL painter.
   Every field must exist in every palette: palette() mixes field by field over the lower palette's keys.
   Also here (contracts.md B.6): LIGHT, the lighting states of art-spec.md 2.2; TONES, the material base colours of
   art-spec 2.4; GEO, the composition contract of art-spec 1.1 (GEO.SHIP_PTS is attached by art-ships.js, W1).
   Literals only: this file loads before util.js, so mix(), shade() and hexToRgb() do not exist yet. Every field is a
   finite number or a 6-digit '#rrggbb' and is present in all four entries. GEO is a plain object: never freeze it
   (art-ships.js writes GEO.SHIP_PTS at load, and that write would throw). */
const PALETTES = [
  {skyTop:'#3f78b8',skyMid:'#8fbde0',skyLow:'#ebe6d2',seaFar:'#5a93b0',seaNear:'#1d4f6e',sun:'#fffbe8',sunGlow:'#fff0b8',
   cloud:'#ffffff',cloudShade:'#c3d2e2',sand:'#e6d2a0',dune:'#d2b97f',duneDark:'#9c8452',grass:'#86973f',cedar:'#2e4a2b',
   land:'#6d8aa0',tint:'#000000',sunY:120,dusk:0,
   glSkyTop:'#3f78b8',glSkyMid:'#8fbde0',glSkyLow:'#ebe6d2'},
  {skyTop:'#4a6aa6',skyMid:'#e9b97c',skyLow:'#f8d99c',seaFar:'#7b98a4',seaNear:'#23465e',sun:'#fff0c0',sunGlow:'#ffc860',
   cloud:'#ffe7c4',cloudShade:'#d0937a',sand:'#e8c48a',dune:'#c9a467',duneDark:'#8f6f3f',grass:'#848236',cedar:'#2b3f26',
   land:'#7a7f8c',tint:'#ff9a30',sunY:192,dusk:.45,
   glSkyTop:'#4d6da8',glSkyMid:'#a3b2cf',glSkyLow:'#eccdb2'},
  {skyTop:'#262a5c',skyMid:'#b3577a',skyLow:'#f59c5a',seaFar:'#7a5e7a',seaNear:'#1c2440',sun:'#ffd590',sunGlow:'#ff7a48',
   cloud:'#f4a37c',cloudShade:'#6c3e68',sand:'#b88d6e',dune:'#8f6b58',duneDark:'#523c3b',grass:'#5d5b31',cedar:'#1b261f',
   land:'#4c4366',tint:'#ff5a30',sunY:240,dusk:1,
   glSkyTop:'#262a5c',glSkyMid:'#86669a',glSkyLow:'#b78a9c'},
  // night (stub values from N12: its sky and sea colours; land at dusk x .35 with a faint blue cast; W2 tunes them)
  {skyTop:'#0b1230',skyMid:'#1e2a55',skyLow:'#3a3e66',seaFar:'#1a2440',seaNear:'#0a1022',sun:'#2a2e55',sunGlow:'#3a3e66',
   cloud:'#2a3256',cloudShade:'#1c2344',sand:'#3b302d',dune:'#2f2627',duneDark:'#1d181e',grass:'#20211b',cedar:'#0d1216',
   land:'#1b1a2b',tint:'#203060',sunY:300,dusk:1,
   glSkyTop:'#0b1230',glSkyMid:'#1e2a55',glSkyLow:'#3a3e66'}
];

// The lighting states (art-spec.md 2.2), indexed like PALETTES and S.mix. Art.light() blends them (scene.js).
//   keyAz, keyEl  where the key light comes from: degrees clockwise from straight ahead as seen by the viewer
//                 (90 = from the right, 180 = from straight behind; the WebGL painter's sunAz), and its elevation.
//                 0-2 is the sun (behind us, never in the frame); 2 is the western afterglow; 3 is the moon, ahead.
//   key, keyK     key colour and strength; fill: skylight on shaded sides; E exposure and shadeK for Art.tone()
//   bounce(K)     light from the sand, from below; rim(K) light on edges (cool sky by day, the moon at night)
//   cast          1 = cast shadows (castRel: degrees left of straight up the screen; castL: length per unit height);
//                 0 = contact shadows only. shadow, shadowA: the colour and alpha of cast and contact shadows.
//   haze(K), whitecap  aerial haze and whitecap colours; lamp, stars, moon: their default amounts in this state
const LIGHT = [
  {keyAz: 143, keyEl: 38, key: '#fff4e0', keyK: 1, fill: '#a9c4e0', E: 1, shadeK: .62, bounce: '#e8d6a8', bounceK: .15,
   rim: '#cfe0f0', rimK: .25, cast: 1, castRel: 37, castL: 1.28, shadow: '#4f5f80', shadowA: .35, haze: '#dce4e6',
   hazeK: .55, whitecap: '#ffffff', lamp: 0, stars: 0, moon: 0},
  {keyAz: 171, keyEl: 11.5, key: '#ffc98a', keyK: 1, fill: '#8fa7cc', E: .97, shadeK: .5, bounce: '#e9c79a', bounceK: .12,
   rim: '#b9c6e0', rimK: .2, cast: 1, castRel: 9, castL: 4.9, shadow: '#41496e', shadowA: .45, haze: '#ddd5d2',
   hazeK: .45, whitecap: '#ffe2b8', lamp: 0, stars: 0, moon: 0},
  {keyAz: 182, keyEl: 4, key: '#e7a88e', keyK: .55, fill: '#6e7ba8', E: .66, shadeK: .8, bounce: '#e9c79a', bounceK: 0,
   rim: '#b9c6e0', rimK: 0, cast: 0, castRel: 9, castL: 0, shadow: '#2a2f48', shadowA: .3, haze: '#8e86a6',
   hazeK: .4, whitecap: '#d9c6d2', lamp: 1, stars: 0, moon: 0},
  {keyAz: 0, keyEl: 2, key: '#f7e3b0', keyK: .25, fill: '#3a4a80', E: .3, shadeK: .85, bounce: '#e9c79a', bounceK: 0,
   rim: '#f7d9a0', rimK: .35, cast: 0, castRel: 9, castL: 0, shadow: '#0a0e1e', shadowA: .35, haze: '#2a2e50',
   hazeK: .3, whitecap: '#8a90b0', lamp: 1, stars: 1, moon: 1},
];
// Material base colours in flat afternoon light (art-spec.md 2.4); Art.tone(name, n) lights them. Add materials here.
const TONES = {granite: '#b9b3a8', sand: '#e3cfa0', canvas: '#e3d9c0', cedar: '#2f4632', goldenrod: '#e2b93b',
  scarlet: '#b3261e', skin: '#e8c3a0'};
// The composition contract (art-spec.md 1.1), world units at zoom 1. Positions only: nothing draws from it yet.
const GEO = {
  VIEW: {bearing: 100, pxPerDeg: 21.3},          // x = 640 + (bearing - 100) * 21.3; y = HORIZON - elevation * 21.3
  TOWER: {x: 1188, base: 452, top: 386},         // masonry; the lantern, dome and finial rise to y 366.5
  LANTERN: {x: 1188, y0: 366.5, y1: 386, w: 17},
  HOUSE: {x0: 1081, x1: 1143, ground: 452, eaves: 426, ridge: 399, chimney: 385},
  DOOR: {x: 1112, y: 452}, BENCH: {x: 1094, y: 447}, DRUM: {x: 1117, y: 456},
  HIDE_CEDAR: {x0: 1122, x1: 1178, y0: 428, y1: 526},    // the cedar the sisters hide behind (N5): back-dune plane; its
                                                          // foliage hides the point behind it (x 1132-1168, y 440-458)
  POINT: {x0: 1020, x1: 1280, y0: 446, y1: 456, water: 458},
  BAR: {x0: 1195, x1: 1280, y0: 438, y1: 452},
  FIRST_CLIFF: {x0: 1212, foot: 448, top: 410},
  VESSELS: [{x: 385, kind: 'sloop'}, {x: 735, kind: 'schooner'}, {x: 1050, kind: 'chebacco'}],
  SHIP: {x: 640, y: 255, scale: .62},
};
