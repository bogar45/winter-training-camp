'use strict';
/* The Army of Two: time-of-day palettes, indexed by S.mix: 0 afternoon (round 1, 3 pm), 1 golden hour (round 2,
   5:30 pm), 2 dusk (round 3, about 6:50 pm) and 3 night (narrative N12, the epilogue's last world shot, about 8 pm).
   Owner: W2b (sky, sea and light); see aot/contracts.md B.6. palette() in scene.js blends neighbouring entries.
   The view looks east, out to sea; the sun is behind the viewer in every round (art-spec 2.1), so these are the
   colours of the EASTERN sky: blue by day, the Earth's shadow and the Belt of Venus at dusk, never a sunset glow.
   Both sky painters use them: the 2D fallback in scene.js and the WebGL painter (gl-sky-sea.js).

   Fields (every field is in every entry: palette() mixes field by field over the lower entry's keys):
     skyTop, skyMid, skyLow, horizon   sky at y 0, ~170, ~235 and the horizon (art-spec 2.3); glSky* are the same
                                       colours for the WebGL painter (kept separate for old callers); skyMidH is the
                                       height (0 horizon .. 1 top of the frame) where skyMid is reached: .32 (y 170),
                                       .62 at dusk (lavender from y 95 up, the Belt of Venus below it: the bible's
                                       three dusk bands)
     belt, shadowBand                  Belt of Venus and Earth's shadow colours (their strength follows sunEl)
     sunAz, sunEl                      where the sun is: degrees clockwise from the view direction (180 = straight
                                       behind) and its elevation; drives the twilight bands and the cloud lighting
     haze                              the WebGL painter's horizon haze (chosen so its horizon lands on `horizon`)
     cloud, cloudBase, cloudShade      cumulus lit face, flat base, shaded underside (art-spec 2.3)
     cover, cirrus, wind               cloud cover 0..1, high cirrus 0..1, breeze 0..1 (swell, ripples, cloud drift)
     seaFar, seaNear                   the far and the near sea as other art tints toward them (the warship's reflection
                                       reads seaFar); night keeps contracts.md B.6's #1a2440 / #0a1022
     sea252, sea300, sea400, shallow   the sea's mean colour at y 252, 300 and 400 and in the shallows (y 455-488), art-
                                       spec 2.3: both sea painters grade their rows toward these
     seaBodyFar, seaBodyNear           the water's own colour at the horizon and at the beach, under the reflection of
                                       the sky (the painters' input)
     sun, sunGlow                      the key light's colour (the sun, the afterglow, the moon); no sun is drawn
     sand, dune, duneDark, grass, cedar, land   land colours relit for each state with art-spec 2.4's formula
                                       (land: First Cliff, 25% toward the horizon haze); night is N12's rule, dusk x .35
                                       with a faint blue cast
     tint                              colour of render's dusk wash (kept close to the state's own light)
     sunY, dusk, night                 sunY is unused (no sun disc); dusk 0 .45 1 1; night 0 0 0 1 (the WebGL night input)

   Also here (contracts.md B.6): LIGHT, the lighting states of art-spec 2.2; TONES, the material base colours of
   art-spec 2.4 and bible 7.1 (Art.tone lights them); GEO, the composition contract of art-spec 1.1 (GEO.SHIP_PTS is
   attached by art-ships.js, W1).
   Literals only: this file loads before util.js, so mix(), shade() and hexToRgb() do not exist yet. Every field is a
   finite number or a 6-digit '#rrggbb' and is present in all four entries. GEO is a plain object: never freeze it
   (art-ships.js writes GEO.SHIP_PTS at load, and that write would throw). */
const PALETTES = [
  // 0 afternoon, 3 pm: sun 38 degrees up, 37 degrees right of straight behind
  {skyTop: '#3e73b4', skyMid: '#78a9d6', skyLow: '#bcd2e2', horizon: '#dce4e6',
   glSkyTop: '#3e73b4', glSkyMid: '#78a9d6', glSkyLow: '#bcd2e2', skyMidH: .32,
   belt: '#d9a2a6', shadowBand: '#5a6182', sunAz: 143, sunEl: 38, haze: '#eaece8',
   cloud: '#ffffff', cloudBase: '#e6ecf2', cloudShade: '#9fb2c8', cover: .3, cirrus: 0, wind: .55,
   seaFar: '#5a93b0', seaNear: '#1d4f6e', sea252: '#9db9cc', sea300: '#4f86ac', sea400: '#2d6585', shallow: '#3e8a8c',
   seaBodyFar: '#2f6f93', seaBodyNear: '#1b5370',
   sun: '#fff4e0', sunGlow: '#fff4e0',
   sand: '#e3cfa0', dune: '#d2b97f', duneDark: '#9c8452', grass: '#86973f', cedar: '#2e4a2b', land: '#96a179',
   tint: '#dce4e6', sunY: 120, dusk: 0, night: 0},
  // 1 golden hour, 5:30 pm: sun 11.5 degrees up, nearly behind; the eastern sky stays blue
  {skyTop: '#4a6fa8', skyMid: '#86a3c6', skyLow: '#c8ccd6', horizon: '#ddd5d2',
   glSkyTop: '#4a6fa8', glSkyMid: '#86a3c6', glSkyLow: '#c8ccd6', skyMidH: .32,
   belt: '#d9a2a6', shadowBand: '#5a6182', sunAz: 171, sunEl: 11.5, haze: '#eadbcf',
   cloud: '#ffe0b3', cloudBase: '#f2c99a', cloudShade: '#8e8fa8', cover: .35, cirrus: .45, wind: .46,
   seaFar: '#7b98a4', seaNear: '#23465e', sea252: '#a8b4c4', sea300: '#6f8fae', sea400: '#315e7e', shallow: '#4a7f80',
   seaBodyFar: '#3f6a88', seaBodyNear: '#23495f',
   sun: '#ffc98a', sunGlow: '#ffc98a',
   sand: '#e3aa65', dune: '#d2984f', duneDark: '#906c41', grass: '#867b25', cedar: '#334018', land: '#968a5c',
   tint: '#ffc98a', sunY: 192, dusk: .45, night: 0},
  // 2 dusk, about 6:50 pm: sun 3 degrees below; the Earth's shadow rises in the east, the Belt of Venus above it
  {skyTop: '#2c3a6a', skyMid: '#a99bc0', skyLow: '#b59cb4', horizon: '#46506e',
   glSkyTop: '#2c3a6a', glSkyMid: '#a99bc0', glSkyLow: '#b59cb4', skyMidH: .62,
   belt: '#d9a2a6', shadowBand: '#5a6182', sunAz: 182, sunEl: -3, haze: '#323f5a',
   cloud: '#f4a8a0', cloudBase: '#d99a9c', cloudShade: '#5e5a7e', cover: .4, cirrus: .55, wind: .35,
   seaFar: '#7a5e7a', seaNear: '#1c2440', sea252: '#9a8caa', sea300: '#6a6a92', sea400: '#33395e', shallow: '#3d4a62',
   seaBodyFar: '#4b4a6c', seaBodyNear: '#272d48',
   sun: '#e7a88e', sunGlow: '#e7a88e',
   sand: '#a88274', dune: '#9b735b', duneDark: '#785d45', grass: '#625d2b', cedar: '#242e1c', land: '#565448',
   tint: '#8e86a6', sunY: 240, dusk: 1, night: 0},
  // 3 night, about 8 pm (N12): the moon rises out of the sea; land is dusk x .35 with a faint blue cast
  {skyTop: '#0b1230', skyMid: '#1e2a55', skyLow: '#3a3e66', horizon: '#3a3e66',
   glSkyTop: '#0b1230', glSkyMid: '#1e2a55', glSkyLow: '#3a3e66', skyMidH: .32,
   belt: '#d9a2a6', shadowBand: '#2e3760', sunAz: 195, sunEl: -15, haze: '#3a3e66',
   cloud: '#2a3256', cloudBase: '#232a4c', cloudShade: '#1c2344', cover: .22, cirrus: .2, wind: .3,
   seaFar: '#1a2440', seaNear: '#0a1022', sea252: '#1a2440', sea300: '#141e38', sea400: '#0d1530', shallow: '#0a1022',
   seaBodyFar: '#141c34', seaBodyNear: '#0a1022',
   sun: '#3a3e66', sunGlow: '#3a3e66',
   sand: '#362d31', dune: '#322929', duneDark: '#282223', grass: '#22221c', cedar: '#101517', land: '#1e2024',
   tint: '#2a2e50', sunY: 300, dusk: 1, night: 1}
];

// The lighting states (art-spec.md 2.2), indexed like PALETTES and S.mix. Art.light() blends them (scene.js).
//   keyAz, keyEl  where the key light comes from: degrees clockwise from straight ahead as seen by the viewer
//                 (90 = from the right, 180 = from straight behind; the WebGL painter's sunAz), and its elevation.
//                 0-1 is the sun (behind us, never in the frame); 2 is the western afterglow; 3 is the moon, ahead.
//   key, keyK     key colour and strength; fill: skylight on shaded sides; E exposure and shadeK for Art.tone()
//   bounce(K)     light from the sand, from below; rim(K) light on edges (cool sky by day, the moon at night)
//   cast          1 = cast shadows (castRel: degrees left of straight up the screen; castL: length per unit height);
//                 0 = contact shadows only. shadow, shadowA: the colour and alpha of cast and contact shadows.
//   haze(K), whitecap  aerial haze and whitecap colours; lamp, stars, moon: their default amounts in this state
//                 (Art.light() starts the stars at mix 2.3, art-spec 2.6, rather than blending them from mix 2)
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
// Material base colours in flat afternoon light (art-spec.md 2.4 and its section 1 tables; bible 7.1). Art.tone(name,
// n) lights them for the current state, and also accepts a '#rrggbb' base directly. Add materials here. The grey* keys
// have gray* twins with the same values (either spelling works).
const TONES = {
  // the anchor materials of art-spec 2.4
  granite: '#b9b3a8', sand: '#e3cfa0', canvas: '#e3d9c0', cedar: '#2f4632', goldenrod: '#e2b93b', scarlet: '#b3261e',
  skin: '#e8c3a0',
  // the tower, lantern and house (art-spec 1.2-1.4)
  joint: '#d6d0c3', stoneBase: '#8f8a80', lichen: '#8e9a86', wall: '#a79c8b', roof: '#9a968e', brick: '#8e4b3a',
  brickCap: '#6e3a2d', planks: '#5a4632', iron: '#2b2520', glass: '#2a2f35', trim: '#d8d2c2', dome: '#5a3a26',
  bench: '#7a6a55', interior: '#3a2a1e',
  // the point, beach, dunes and plants (art-spec 1.5, 1.7)
  pointSand: '#dcc9a0', cobble: '#9c948a', boulder: '#7f7a72', wetRock: '#5a5650', wetSand: '#b49e7a',
  shell: '#cfc4b0', pebble: '#8a8277', cliffScarp: '#b59b72', cliffGrass: '#7e8b55', field: '#a9a160',
  field2: '#8d9a54', stoneWall: '#9c968c', beachgrass: '#7f9a4a', grassGold: '#c2a65a', seedHead: '#cdb47a',
  stem: '#6e7f3e', bayberry: '#7d8b6a', plum: '#6f7a4e', plumFruit: '#5b3a5e', pine: '#3e5a36',
  pineBark: '#4a3a2e', cedarBark: '#6b3f2a', stake: '#7a6a55',
  // ships and boats (art-spec 1.8-1.10)
  hull: '#161616', ochre: '#c9a23a', copper: '#a8643a', verdigris: '#5f8a78', mast: '#b59a68', yard: '#1a1a1a',
  rigging: '#2a2622', canvasBase: '#cfc2a3', gasket: '#5a5040', lidRed: '#8e2a22', topsides: '#1e1e1e',
  stripe: '#d8d2c2', sail: '#dcd3be', sailTan: '#b8ae96', oar: '#c8b48a',
  // people and their things (art-spec 1.12, bible 7.1)
  skinSea: '#d4a27e', hair: '#3b2a20', hairLight: '#5a3a24', indigo: '#2e3f66', indigoFaded: '#46597f',
  madder: '#9c3126', rust: '#a4552e', check: '#3c5a8a', linen: '#ede6d6', kerchief: '#f1ece0', shawl: '#e6dcc3',
  shawlBorder: '#6b4f36', greyWool: '#7f7b73', grayWool: '#7f7b73', cloak: '#8e2a22', shoes: '#2a2420', motherGown: '#3a3a44',
  slops: '#1f2a44', duck: '#e8e2d2', tarHat: '#151515', straw: '#cdb574', facings: '#1b2440', belts: '#f2f0e8',
  brass: '#c9a23a', breeches: '#ece8de', greyTrousers: '#8a8a86', grayTrousers: '#8a8a86', stock: '#5a3a24', steel: '#8e949a',
  navy: '#19213a', gold: '#c9a227', homespun: '#6b5b45', greyCoat: '#7a776f', grayCoat: '#7a776f', dullBlue: '#4a5568',
  frock: '#d9cfb8', boxwood: '#d8b878', ferrule: '#b8913a', drumShell: '#2f5a55', drumNatural: '#8a6a44',
  hemp: '#c8b48a', leather: '#6b4a2e', calfskin: '#e9dfc8', sticks: '#4a3424', spyglass: '#2a2420'};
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
  MOON: {x: 680, y0: 262, y1: 224, r: 26, halo: 70},     // N12: rising out of the sea almost due east (bible 5.6)
  SURF: {y0: 471, y1: 484, swash0: 480, swash1: 490, wet: 497, period: 10.5},   // beach break, swash, wet sand
                                                                                 // (art-spec 1.5, 3.8)
};
