'use strict';
/* The Army of Two: hud & highway */
function drawHighway(c, t) {
  const g = c.createLinearGradient(0, HW_Y, 0, H);
  g.addColorStop(0, '#efdfb4'); g.addColorStop(1, '#d9c08a');
  c.fillStyle = g; c.fillRect(0, HW_Y, W, H - HW_Y);
  c.fillStyle = '#5a3a1e'; c.fillRect(0, HW_Y - 3, W, 5);
  c.fillStyle = 'rgba(90,58,30,.15)'; c.fillRect(0, (ROW_Y[0] + ROW_Y[1]) / 2 - .5, W, 1);
  // staff lines on fife row
  c.strokeStyle = 'rgba(70,45,20,.18)'; c.lineWidth = 1;
  for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(HIT_X - 30, ROW_Y[0] + i * 6); c.lineTo(W, ROW_Y[0] + i * 6); c.stroke(); }
  c.strokeStyle = 'rgba(70,45,20,.22)'; c.setLineDash([6, 6]); c.beginPath(); c.moveTo(HIT_X - 30, ROW_Y[1]); c.lineTo(W, ROW_Y[1]); c.stroke(); c.setLineDash([]);
  if (S.mode === 'play') {
    const beat = S.e8 * 2;
    const k0 = Math.floor((t - S.origin) / beat) - 1;
    for (let k = k0; k < k0 + 14; k++) {
      const bt = S.origin + k * beat, x = HIT_X + (bt - t) * PX_PER_S;
      if (x < HIT_X - 40 || x > W) continue;
      const bar = ((k % 4) + 4) % 4 === 0;
      c.fillStyle = bar ? 'rgba(70,45,20,.35)' : 'rgba(70,45,20,.12)'; c.fillRect(x - (bar ? 1 : .5), HW_Y + 6, bar ? 2 : 1, H - HW_Y - 12);
    }
  }
  // targets
  for (let l = 0; l < 2; l++) {
    const y = ROW_Y[l], flash = (l === 0 ? S.animF : S.animD) + beatPulse() * .8;
    c.fillStyle = `rgba(255,255,255,${.35 + flash * .5})`; c.beginPath(); c.arc(HIT_X, y, 22 + flash * 3, 0, Math.PI * 2); c.fill();
    c.strokeStyle = l === 0 ? '#8a6418' : '#8e2224'; c.lineWidth = 3; c.beginPath(); c.arc(HIT_X, y, 22 + flash * 3, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 1.5; c.beginPath(); c.arc(HIT_X, y, 15, 0, Math.PI * 2); c.stroke();
  }
  // notes
  if (S.mode === 'play') {
    const horizon = (W - HIT_X + 40) / PX_PER_S;
    for (let i = Math.max(0, S.ni - 30); i < S.notes.length; i++) {
      const n = S.notes[i];
      if (n.t > t + horizon) break;
      let x = HIT_X + (n.t - t) * PX_PER_S, y = ROW_Y[n.lane], a = 1;
      if (n.st === 1) { const k = (t - n.ht) / .25; if (k > 1) continue; a = 1 - k; drawNote(c, HIT_X, y, n.lane, a, 1 + k * .8); continue; }
      if (n.st === 2) { a = clamp(1 - (t - n.ht) / .4, 0, 1); if (a <= 0) continue; }
      if (x < -30) continue;
      drawNote(c, x, y, n.lane, a, 1, n.st === 2);
      if (S.round === 0 && n.st === 0 && n.t - S.origin < S.e8 * 32) { c.font = 'bold 19px Georgia'; c.textAlign = 'left'; c.fillStyle = n.lane ? '#8e2224' : '#7a520e'; c.fillText(touchUI() ? 'tap' : (n.lane ? 'J' : 'F'), x + 22, y + 7); }
    }
  }
  // labels
  c.textAlign = 'left'; c.fillStyle = '#4a2e14';
  c.font = '22px "IM Fell English SC", Georgia';
  c.fillText('Fife', 14, ROW_Y[0] + 2); c.fillText('Drum', 14, ROW_Y[1] + 2);
  c.font = 'italic 13px "IM Fell English", Georgia'; c.fillStyle = 'rgba(74,46,20,.75)';
  const touch = matchMedia('(pointer:coarse)').matches;
  c.fillText(touch ? 'tap this row' : 'key F', 14, ROW_Y[0] + 18); c.fillText(touch ? 'tap this row' : 'key J', 14, ROW_Y[1] + 18);
  // combo
  if (S.combo >= 5 && S.mode === 'play') {
    c.textAlign = 'center'; c.font = '26px "IM Fell English SC", Georgia';
    c.fillStyle = 'rgba(30,20,10,.55)'; c.fillText(`${S.combo} in a row`, HIT_X + 1, HW_Y - 13);
    c.fillStyle = '#fff3cf'; c.fillText(`${S.combo} in a row`, HIT_X, HW_Y - 14);
  }
}
function drawNote(c, x, y, lane, a, sc, missed) {
  c.save(); c.globalAlpha = a; c.translate(x, y); c.scale(sc, sc);
  if (lane === 0) {
    c.fillStyle = missed ? '#9a8f7a' : '#e2a72e'; c.beginPath(); c.ellipse(0, 0, 18, 14, -.3, 0, Math.PI * 2); c.fill();
    c.strokeStyle = missed ? '#6a5f4a' : '#7a520e'; c.lineWidth = 2; c.stroke();
    c.fillStyle = missed ? '#5a5040' : '#3a2408'; c.font = 'bold 20px Georgia'; c.textAlign = 'center'; c.fillText('♪', 0, 7);
  } else {
    c.fillStyle = missed ? '#9a8f7a' : '#b3282b'; c.beginPath(); c.arc(0, 0, 17, 0, Math.PI * 2); c.fill();
    c.strokeStyle = missed ? '#6a5f4a' : '#5a1012'; c.lineWidth = 2.5; c.stroke();
    c.strokeStyle = '#f2e6c8'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-11, -6); c.lineTo(-5, 6); c.lineTo(0, -6); c.lineTo(5, 6); c.lineTo(11, -6); c.stroke();
  }
  c.restore();
}

function panel(c, x, y, w, h) {
  c.fillStyle = 'rgba(244,231,198,.88)'; rr(c, x, y, w, h, 6); c.fill();
  c.strokeStyle = 'rgba(90,58,30,.7)'; c.lineWidth = 1.5; rr(c, x + 3, y + 3, w - 6, h - 6, 4); c.stroke();
}
function drawHUD(c, t) {
  if (S.mode !== 'play' && S.mode !== 'between') return;
  // left: round + score
  panel(c, 14, 12, 390, 62);
  drawCameo(c, 50, 43, t);
  c.textAlign = 'left'; c.fillStyle = '#6e1b1c'; c.font = '20px "IM Fell English SC", Georgia';
  c.fillText(`Round ${S.round + 1}: ${ROUNDS[S.round].name}`, 86, 37);
  c.fillStyle = '#2a1a0e'; c.font = '24px "IM Fell English SC", Georgia'; c.fillText(S.score.toLocaleString(), 86, 64);
  c.font = 'italic 14px "IM Fell English", Georgia'; c.fillStyle = '#5a4129'; c.textAlign = 'right';
  const mult = 1 + Math.min(2, Math.floor(S.combo / 10) * .5);
  c.fillText(mult > 1 ? `×${mult} streak bonus` : 'points', 392, 63);
  // centre: phantom militia meter
  const mw = 380, mx = W / 2 - mw / 2;
  panel(c, mx, 12, mw, 62);
  c.textAlign = 'center'; c.fillStyle = '#1d2f4f'; c.font = '18px "IM Fell English SC", Georgia';
  const men = Math.round(S.meter * 9.5);
  const ready = S.meter >= 99 && S.mode === 'play';
  if (ready) { c.fillStyle = `rgba(110,27,28,${.75 + Math.sin(t * 8) * .25})`; c.fillText(touchUI() ? 'Grand Huzzah ready! Tap here!' : 'Grand Huzzah ready! Press SPACE!', W / 2, 35); }
  else if (S.meter < 15 && S.mode === 'play' && S.boats.some(b => b.st === 'row')) { c.fillStyle = `rgba(158,42,43,${.8 + Math.sin(t * 6) * .2})`; c.fillText('The British grow bold! Play on!', W / 2, 35); }
  else c.fillText(men > 0 ? `The British hear ${men.toLocaleString()} militiamen` : 'The British hear… nothing yet', W / 2, 35);
  c.fillStyle = 'rgba(40,30,20,.25)'; rr(c, mx + 18, 46, mw - 36, 14, 7); c.fill();
  const gg = c.createLinearGradient(mx + 18, 0, mx + mw - 18, 0);
  if (ready) { gg.addColorStop(0, '#b8860b'); gg.addColorStop(1, '#ffe08a'); } else { gg.addColorStop(0, '#2c4673'); gg.addColorStop(1, '#6f9de0'); }
  c.fillStyle = gg; rr(c, mx + 18, 46, Math.max(14, (mw - 36) * S.meter / 100), 14, 7); c.fill();
  // right: schooners & barges
  panel(c, W - 290, 12, 276, 62);
  c.textAlign = 'left'; c.fillStyle = '#2a1a0e'; c.font = '16px "IM Fell English SC", Georgia';
  c.fillText('Harbor ships', W - 278, 33);
  for (let i = 0; i < 3; i++) {
    const s = S.schooners[i], x = W - 270 + i * 34, y = 56;
    c.fillStyle = s.burnt ? '#2a2020' : '#2d4a3e'; c.beginPath(); c.moveTo(x - 12, y - 4); c.lineTo(x + 14, y - 4); c.lineTo(x + 9, y + 3); c.lineTo(x - 8, y + 3); c.fill();
    c.strokeStyle = s.burnt ? '#2a2020' : '#4a3626'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y - 4); c.lineTo(x, y - 18); c.stroke();
    if (s.burnt) { c.fillStyle = `rgba(255,120,40,${.6 + Math.sin(t * 8 + i) * .3})`; c.beginPath(); c.arc(x + 2, y - 8, 4, 0, Math.PI * 2); c.fill(); }
    else { c.fillStyle = '#f2e9d4'; c.beginPath(); c.moveTo(x + 1, y - 17); c.lineTo(x + 1, y - 6); c.lineTo(x + 10, y - 6); c.fill(); }
  }
  const R = ROUNDS[S.round], left = S.spawns.filter(s => !s.done).length + S.boats.filter(b => b.st === 'row').length;
  c.textAlign = 'right'; c.fillStyle = '#6e1b1c'; c.font = '16px "IM Fell English SC", Georgia';
  c.fillText('Barges coming', W - 66, 33);
  c.font = '26px "IM Fell English SC", Georgia'; c.fillText(`${left} / ${S.spawns.length}`, W - 66, 62);
  // pause button
  c.fillStyle = '#2a1a0e'; c.fillRect(W - 46, 30, 6, 22); c.fillRect(W - 34, 30, 6, 22);
  // count-in
  if (S.mode === 'play') {
    const beat = S.e8 * 2;
    if (t < S.origin + beat * .5) {
      let label = '';
      for (let i = 0; i < 4; i++) if (t >= S.countIn[i]) label = ['One…', 'Two…', 'Ready…', 'Play!'][i];
      if (t >= S.origin - beat * .1) label = 'Play!';
      if (label) {
        c.textAlign = 'center'; c.font = '64px "IM Fell English SC", Georgia';
        c.fillStyle = 'rgba(20,12,6,.5)'; c.fillText(label, W / 2 + 3, 233);
        c.fillStyle = '#fff4d4'; c.fillText(label, W / 2, 230);
      }
    }
  }
}

function drawPops(c) {
  c.textAlign = 'center';
  for (const p of S.pops) {
    const a = clamp(p.life / .4, 0, 1);
    c.font = `${p.size}px "IM Fell English SC", Georgia`;
    c.fillStyle = `rgba(20,12,6,${a * .6})`; c.fillText(p.text, p.x + 2, p.y + 2);
    c.fillStyle = rgba(p.c, a); c.fillText(p.text, p.x, p.y);
  }
}

function drawCaption(c, t) {
  if (S.mode !== 'intro') return;
  const lines = [[.4, 3.8, 'Scituate Light · September 1814'],
    [3.9, 7.2, 'Rebecca and Abigail Bates keep watch from the lantern gallery…'],
    [7.3, 11.5, 'A British warship. And she is lowering her barges.']];
  for (const [a, b, txt] of lines) {
    const it = S.introT; if (it < a || it > b) continue;
    c.globalAlpha = clamp(Math.min((it - a) / .5, (b - it) / .5), 0, 1);
    c.font = 'italic 30px "IM Fell English", Georgia'; c.textAlign = 'center';
    const w = c.measureText(txt).width + 60;
    c.fillStyle = 'rgba(244,231,198,.92)'; rr(c, W / 2 - w / 2, 520, w, 54, 6); c.fill();
    c.strokeStyle = 'rgba(90,58,30,.7)'; c.lineWidth = 1.5; rr(c, W / 2 - w / 2 + 3, 523, w - 6, 48, 4); c.stroke();
    c.fillStyle = '#2a1a0e'; c.fillText(txt, W / 2, 556);
    c.globalAlpha = 1;
  }
  c.font = 'italic 17px "IM Fell English", Georgia'; c.fillStyle = '#4a2e14'; c.textAlign = 'center';
  c.fillText(touchUI() ? 'Tap anywhere to skip' : 'Press any key to skip', W / 2, H - 30);
}
