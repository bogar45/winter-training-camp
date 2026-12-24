'use strict';
/* The Army of Two: figures: the Bates sisters, the phantom militia, portraits */
const MILITIA = [60, 128, 190, 440, 488, 540, 790, 838, 880, 1135, 1180, 1215, 1255, 240, 700, 1040];
function drawMilitiaman(c, x, y, a, i, t) {
  c.save(); c.globalAlpha = a * .8; c.translate(x, y);
  const s = .9 + hash(i + 33) * .2; c.scale(s, s);
  const halo = c.createRadialGradient(0, -30, 0, 0, -30, 40);
  halo.addColorStop(0, 'rgba(180,210,255,.35)'); halo.addColorStop(1, 'rgba(180,210,255,0)');
  c.fillStyle = halo; c.beginPath(); c.arc(0, -30, 40, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#25385e'; c.beginPath(); c.moveTo(-9, 0); c.lineTo(-7, -34); c.lineTo(7, -34); c.lineTo(9, 0); c.fill();
  c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-7, -33); c.lineTo(7, -14); c.moveTo(7, -33); c.lineTo(-7, -14); c.stroke();
  c.fillStyle = '#e6c7a8'; c.beginPath(); c.arc(0, -40, 5.5, 0, Math.PI * 2); c.fill();
  const lift = S.huzzahT > 0 ? Math.min(1, S.huzzahT * 2) * 16 : 0;
  if (lift) { c.strokeStyle = '#25385e'; c.lineWidth = 3.5; c.beginPath(); c.moveTo(-5, -30); c.lineTo(lift * .4 - 3, -46 - lift); c.stroke(); }
  c.save(); c.translate(lift * .4, -lift); c.rotate(lift * .03);
  c.fillStyle = '#111'; c.beginPath(); c.moveTo(-10, -44); c.lineTo(0, -52); c.lineTo(10, -44); c.lineTo(0, -46); c.fill();
  c.restore();
  c.strokeStyle = '#2b1d12'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(6, -6); c.lineTo(10, -62); c.stroke();
  c.strokeStyle = '#cfd6e0'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(10, -62); c.lineTo(10.6, -72); c.stroke();
  if (i === 7 && S.meter > 75) { // colours
    c.strokeStyle = '#2b1d12'; c.lineWidth = 2; c.beginPath(); c.moveTo(-10, 0); c.lineTo(-10, -78); c.stroke();
    const w = Math.sin(t * 3) * 3; c.fillStyle = '#e8e2d0'; c.beginPath(); c.moveTo(-10, -78); c.quadraticCurveTo(-24, -76 + w, -38, -78); c.lineTo(-38, -60); c.quadraticCurveTo(-24, -58 + w, -10, -60); c.fill();
    c.fillStyle = '#2e6b3a'; c.beginPath(); c.moveTo(-24, -76); c.lineTo(-28, -64); c.lineTo(-20, -64); c.fill();
  }
  c.restore();
}

function drawSister(c, x, y, who, t, sc = 1.6) {
  const P = S.P;
  c.save(); c.translate(x, y); c.scale(sc, sc);
  const run = S.running > 0 && S.mode === 'play' ? Math.abs(Math.sin(t * 18)) * 4 : 0;
  c.translate(0, -run - (sc > 1 ? beatPulse() * 2 : 0));
  const fife = who === 0, wind = Math.sin(t * 2.2 + who) * 2 + Math.sin(t * 5.3 + who) * .8;
  const dress = fife ? '#365888' : '#8a3a2c', dressD = fife ? '#1f3556' : '#561f17', bodice = fife ? '#2a466e' : '#6e2c22';
  const shawl = fife ? '#cdb489' : '#ddd3bb';
  c.rotate((fife ? -S.animF * 3 : 0) * .02);
  // skirt with folds, lit from the sun side
  const sg = c.createLinearGradient(-17, 0, 17, 0);
  sg.addColorStop(0, dressD); sg.addColorStop(.6, dress); sg.addColorStop(1, mix(dress, P.sunGlow, .2 + P.dusk * .2));
  c.fillStyle = sg; c.beginPath(); c.moveTo(-17 - wind * .6, 0); c.quadraticCurveTo(-14, -26, -9, -50); c.lineTo(9, -50);
  c.quadraticCurveTo(14, -26, 17 - wind * .3, 0); c.quadraticCurveTo(8, 3, 0, 1); c.quadraticCurveTo(-8, 3, -17 - wind * .6, 0); c.fill();
  c.strokeStyle = rgba(dressD, .8); c.lineWidth = .9; c.beginPath();
  for (const fx of [-8, -2, 5, 11]) { c.moveTo(fx * .5, -46); c.quadraticCurveTo(fx * .8 - wind * .2, -22, fx - wind * .3, 0); }
  c.stroke();
  // apron and its tie, blowing in the sea breeze
  c.fillStyle = 'rgba(250,246,232,.93)'; c.beginPath(); c.moveTo(-6, -46); c.lineTo(6, -46); c.lineTo(8 - wind * .2, -4); c.quadraticCurveTo(0, -2, -8 - wind * .3, -4); c.fill();
  c.strokeStyle = 'rgba(250,246,232,.9)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-8, -46); c.quadraticCurveTo(-14 - wind, -42, -18 - wind * 1.6, -36 + wind * .5); c.stroke();
  // bodice
  c.fillStyle = bodice; c.beginPath(); c.moveTo(-9, -48); c.lineTo(-8, -64); c.lineTo(8, -64); c.lineTo(9, -48); c.fill();
  // shawl with a fringed end streaming out
  c.fillStyle = shawl; c.beginPath(); c.moveTo(-10, -64); c.quadraticCurveTo(0, -60, 10, -64); c.lineTo(4, -52); c.quadraticCurveTo(0, -50, -4, -52); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(-9, -62); c.quadraticCurveTo(-15 - wind, -56, -20 - wind * 1.5, -50 + wind * .4); c.lineTo(-15 - wind, -50); c.quadraticCurveTo(-11, -54, -7, -58); c.fill();
  c.strokeStyle = shawl; c.lineWidth = .7; c.beginPath();
  for (let i = 0; i < 4; i++) { c.moveTo(-20 - wind * 1.5 + i * 1.6, -50 + wind * .4 + i * .3); c.lineTo(-21 - wind * 1.8 + i * 1.6, -46 + wind * .4); }
  c.stroke();
  // neck, face
  c.fillStyle = '#f1c9a5'; c.fillRect(-2, -68, 4, 5);
  c.beginPath(); c.arc(0, -74, 8, 0, Math.PI * 2); c.fill();
  const hair = fife ? '#5a3a20' : '#8a5a2a', side = fife ? -1 : 1;
  c.fillStyle = hair; c.beginPath(); c.arc(0, -76, 8.5, Math.PI * .95, Math.PI * 2.05); c.fill();
  c.beginPath(); c.arc(-side * 7, -71, 2.4, 0, Math.PI * 2); c.arc(-side * 7.5, -67.5 - wind * .15, 2, 0, Math.PI * 2); c.fill();
  c.fillStyle = 'rgba(225,110,100,.35)'; c.beginPath(); c.arc(side * 4, -71, 2, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#2a1a10'; c.beginPath(); c.arc(side * 3, -74.5, 1.1, 0, Math.PI * 2); c.fill();
  // mob cap with ribbon
  c.fillStyle = '#fbf6ea'; c.beginPath(); c.ellipse(0, -81, 11.5, 6.5, 0, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#d9cfba'; c.lineWidth = 1; c.beginPath(); c.ellipse(0, -79, 11.5, 4, 0, 0, Math.PI); c.stroke();
  c.strokeStyle = fife ? '#9e2a2b' : '#2c4673'; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(-10, -79); c.lineTo(10, -79); c.moveTo(-10, -79); c.quadraticCurveTo(-15 - wind, -78, -19 - wind * 1.4, -74 + wind * .3); c.stroke();
  // warm rim light from the sun
  c.strokeStyle = rgba(P.sunGlow, .15 + P.dusk * .55); c.lineWidth = 1.3; c.beginPath();
  c.arc(0, -74, 8, -1.2, .9); c.moveTo(9.5, -48); c.quadraticCurveTo(14.5, -26, 17.5, 0); c.stroke();
  if (fife) {
    const up = S.animF * 2;
    c.strokeStyle = '#c8a268'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(-4, -70 - up); c.lineTo(-30, -74 - up); c.stroke();
    c.fillStyle = '#3a2412'; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(-12 - i * 4.5, -71.6 - up - i * .62, .8, 0, Math.PI * 2); c.fill(); }
    c.strokeStyle = bodice; c.lineWidth = 4; c.beginPath(); c.moveTo(-6, -60); c.lineTo(-12, -71 - up); c.moveTo(6, -60); c.lineTo(-22, -72 - up); c.stroke();
    c.fillStyle = '#f1c9a5'; c.beginPath(); c.arc(-12, -71 - up, 1.8, 0, Math.PI * 2); c.arc(-22, -72 - up, 1.8, 0, Math.PI * 2); c.fill();
  } else {
    const dg = c.createLinearGradient(-14, 0, 14, 0); dg.addColorStop(0, '#7e1a1d'); dg.addColorStop(.6, '#b3282b'); dg.addColorStop(1, mix('#b3282b', P.sunGlow, .3));
    c.fillStyle = dg; c.fillRect(-14, -42, 28, 20);
    c.fillStyle = '#e8d5a8'; c.beginPath(); c.ellipse(0, -42, 14, 4, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#f2e6c8'; c.lineWidth = 1; c.beginPath(); for (let i = 0; i < 5; i++) { c.moveTo(-14 + i * 7, -40); c.lineTo(-10.5 + i * 7, -23); c.lineTo(-7 + i * 7, -40); } c.stroke();
    c.fillStyle = '#5a3a20'; c.fillRect(-14, -42, 28, 2); c.fillRect(-14, -24, 28, 2);
    const hit = S.animD;
    c.strokeStyle = '#3a2412'; c.lineWidth = 2.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-8, -52); c.lineTo(-2 - hit * 4, -44 + (1 - hit) * -14); c.moveTo(8, -52); c.lineTo(4, -58 + hit * 12); c.stroke();
    c.strokeStyle = bodice; c.lineWidth = 4; c.beginPath(); c.moveTo(-7, -60); c.lineTo(-9, -52); c.moveTo(7, -60); c.lineTo(9, -52); c.stroke();
    c.fillStyle = '#f1c9a5'; c.beginPath(); c.arc(-9, -52, 1.8, 0, Math.PI * 2); c.arc(9, -52, 1.8, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

function drawCameo(c, x, y, t) {
  c.save(); c.beginPath(); c.ellipse(x, y, 26, 24, 0, 0, Math.PI * 2); c.clip();
  const g = c.createLinearGradient(0, y - 24, 0, y + 24); g.addColorStop(0, S.P.skyMid); g.addColorStop(1, S.P.dune);
  c.fillStyle = g; c.fillRect(x - 30, y - 30, 60, 60);
  drawSister(c, x - 10, y + 52, 0, t, .78); drawSister(c, x + 11, y + 54, 1, t + .3, .78);
  c.restore();
  c.strokeStyle = '#8a6418'; c.lineWidth = 2.5; c.beginPath(); c.ellipse(x, y, 26, 24, 0, 0, Math.PI * 2); c.stroke();
}

// The phantom militia among the cedars: more appear as the meter fills.
function drawMilitia(c, P, t) {
  const count = S.huzzahT > 0 ? MILITIA.length : Math.round(S.meter / 100 * MILITIA.length);
  for (let i = 0; i < MILITIA.length; i++) {
    const tgt = i < count ? 1 : 0;
    S.militiaA[i] = lerp(S.militiaA[i], tgt, .08);
    const a = S.militiaA[i];
    if (a < .02) continue;
    const mx = MILITIA[i], my = backDuneY(mx) + 6 + Math.sin(t * 2 + i) * .8 - beatPulse() * (i % 2 ? 2.5 : 1.5);
    drawMilitiaman(c, mx, my, a, i, t);
  }
}
