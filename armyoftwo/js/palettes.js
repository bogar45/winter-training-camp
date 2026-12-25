'use strict';
/* The Army of Two: time-of-day palettes (one per round: afternoon, golden hour, dusk). Owned by the scene art.
   sky* colours feed the 2D fallback painter; glSky* colours are the eastern (sea-side) sky for the WebGL painter.
   Every string field must exist in every palette: palette() mixes field by field. */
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
   glSkyTop:'#262a5c',glSkyMid:'#86669a',glSkyLow:'#b78a9c'}
];
