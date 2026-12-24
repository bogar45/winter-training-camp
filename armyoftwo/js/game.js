'use strict';
/* The Army of Two: game logic */
function scare(power) {
  const sl = laneOfSisters();
  for (const b of S.boats) {
    if (b.st !== 'row') continue;
    const d = Math.abs(b.lane - sl), prox = d === 0 ? 1 : d === 1 ? .12 : .02;
    b.fear += .04 * power * prox * (.5 + S.meter / 100 * .85) * DIFFS[S.diff].fear / b.tough;
    b.shiver = .3;
    if (b.fear >= 1) flee(b);
  }
}
function flee(b) {
  b.st = 'flee'; b.fear = 1;
  S.stats.repelled++; S.score += 1000;
  S.stats.closest = Math.max(S.stats.closest, b.p);
  if (b.boss) { S.stats.boss = true; S.score += 3000; }
  if (b.p > .85) { S.score += 500; S.stats.closeCalls++; pop('Close call! +500', boatXY(b).x, boatXY(b).y - 10, '#ffb070', 28); }
  { const q = boatXY(b), s = boatScale(b), face = (LANES[b.lane] - SHIP.x) >= 0 ? 1 : -1;
    S.focus = {x: q.x, y: q.y - 30, until: S.clock + 1.3};
    S.parts.push({type: 'hat', x: q.x - 54 * s * face, y: q.y - 36 * s, vx: rand(-50, 50), vy: -150 * s - 60, life: 1.5, max: 1.5, size: 10 * s, rot: 0, vr: rand(-9, 9), c: '#111'});
    for (let i = 0; i < 12; i++) S.parts.push({type: 'splash', x: q.x + rand(-50, 50) * s, y: q.y + 6 * s, vx: rand(-40, 40), vy: rand(-90, -30), life: .7, max: .7, size: 1.5 + s, c: '#fff'}); }
  pop(b.boss ? 'The Admiral flees!' : 'Retreat!', boatXY(b).x, boatXY(b).y - 70 * boatScale(b), '#ffffff', 34);
  if (A) fanfare(A.currentTime + .05, [74, 79, 83]);
  for (let i = 0; i < 3; i++) S.rings.push({x: S.sisX, y: 520, r: 10 + i * 30, life: 1, lane: 2, big: true});
  for (const o of S.boats) {
    if (o === b || o.st !== 'row') continue;
    const d = Math.abs(o.lane - b.lane);
    o.fear += (d === 0 ? .2 : d === 1 ? .12 : .06) / o.tough; o.shiver = .5;
    if (o.fear >= 1) { S.stats.panic++; flee(o); }
  }
}
function grandHuzzah() {
  if (S.mode !== 'play' || S.paused || S.meter < 99) return;
  S.meter = 0; S.huzzahT = 1.8; S.shake = 9; S.stats.huzzahs++;
  for (const b of S.boats) if (b.st === 'row') { b.fear += .34 / b.tough; b.shiver = .8; if (b.fear >= 1) flee(b); }
  for (let i = 0; i < 4; i++) S.rings.push({x: S.sisX, y: 520, r: 10 + i * 60, life: 1.3, lane: 2, big: true});
  pop('Grand Huzzah!', W / 2, 200, '#ffe08a', 60);
  if (A) { fanfare(A.currentTime, [67, 71, 74, 79, 83, 86]); for (let i = 0; i < 4; i++) noise(A.currentTime + i * .07, 1.1, 'bandpass', 600 + i * 260, 1.1, .2, .08); boom(A.currentTime, .4, 60, .5); }
}
function boatXY(b) {
  const p = b.p, e = Math.pow(p, 1.15);
  return {x: lerp(SHIP.x + (b.lane - 1) * 46, LANES[b.lane] - 10, p), y: lerp(SHIP.y + 6, BEACH - 4, e)};
}
function boatScale(b) { return .32 + .88 * Math.pow(b.p, 1.05); }
function spawnBoat(lane, boss) {
  S.boats.push({lane, p: 0, fear: 0, st: 'row', t: 0, shiver: 0, ph: Math.random() * 6, landT: 0, alpha: 0, boss: !!boss, tough: boss ? 1.9 : 1});
  if (boss) { pop("The Admiral's own barge!", SHIP.x, SHIP.y - 60, '#ffe08a', 38); S.focus = {x: SHIP.x, y: SHIP.y, until: S.clock + 1.6}; if (A) boom(A.currentTime, .45, 55, .8); }
  const sx = SHIP.x + (lane - 1) * 30;
  for (let i = 0; i < 6; i++) S.parts.push({type: 'splash', x: sx + rand(-10, 10), y: SHIP.y + 6, vx: rand(-20, 20), vy: rand(-40, -15), life: .7, max: .7, size: 2, c: '#ffffff'});
}
function landBoat(b) {
  b.st = 'landed'; b.landT = 0; b.p = 1;
  S.stats.landed++; S.combo = 0; S.shake = 14;
  let target = S.schooners[b.lane];
  if (target.burnt) {
    const alive = S.schooners.filter(s => !s.burnt).sort((a, c) => Math.abs(a.lane - b.lane) - Math.abs(c.lane - b.lane));
    target = alive[0];
  }
  if (target) { target.burnt = true; target.burn = .001; }
  pop('They have landed!', LANES[b.lane], 420, '#ff8a6a', 30);
  S.flash = .6;
  if (A) { whoosh(A.currentTime); boom(A.currentTime, .4, 60, .6); }
  if (S.schooners.every(s => s.burnt)) S.endT = S.clock + 3;
}

let cardAction = null;
function update(dt) {
  S.clock += dt;
  const t = S.clock;
  S.mix = lerp(S.mix, S.round, 1 - Math.exp(-dt * .6));
  if (Math.abs(S.mix - S.round) < .001) S.mix = S.round;

  const target = LANES[S.lane];
  const dx = target - S.sisX;
  if (Math.abs(dx) > 1) { S.sisX += Math.sign(dx) * Math.min(Math.abs(dx), 1500 * dt); S.running = 1; }
  else { S.sisX = target; S.running = Math.max(0, S.running - dt * 6); }
  S.animF = Math.max(0, S.animF - dt * 6); S.animD = Math.max(0, S.animD - dt * 7);
  S.shake = Math.max(0, S.shake - dt * 30);
  S.flash = Math.max(0, S.flash - dt * .9); S.huzzahT = Math.max(0, S.huzzahT - dt);
  if (S.mode !== 'intro') S.fog = Math.max(0, S.fog - dt / 16);
  if (S.mode === 'intro') {
    S.introT += dt;
    if (S.introT > 6.6 && !S.boats.length) for (const l of [0, 2]) { spawnBoat(l); S.boats[S.boats.length - 1].st = 'demo'; }
    for (const b of S.boats) if (b.st === 'demo') b.p = Math.min(.25, b.p + dt * .02);
    if (S.introT >= 11.5) roundIntro(0);
  }
  // camera
  if (S.mode === 'intro') {
    const k = easeIO(clamp(S.introT / 9.5, 0, 1));
    S.cam = {x: lerp(1150, CX, k), y: lerp(272, CY, k), z: lerp(2.6, 1, k)};
  } else {
    let tz = 1, tx = CX, ty = CY;
    if (S.focus && S.clock < S.focus.until) { tz = 1.09; tx = S.focus.x; ty = S.focus.y; }
    const k = 1 - Math.exp(-dt * 3.5);
    S.cam.z = lerp(S.cam.z, tz, k); S.cam.x = lerp(S.cam.x, tx, k); S.cam.y = lerp(S.cam.y, ty, k);
  }
  if (Math.random() < dt * 5) S.parts.push({type: 'mist', x: rand(0, W), y: BEACH - rand(0, 14), vx: rand(8, 22), vy: rand(-14, -6), life: rand(1.5, 3), max: 3, size: rand(1, 2.4), c: '#ffffff'});

  if (S.mode === 'play') {
    // backing band
    if (A) {
      while (S.origin + S.schedK * S.e8 < t + .25) {
        const k = S.schedK, tt = S.origin + k * S.e8, pos = k % 64, e = k % 8, m = Math.floor(pos / 8);
        if (tt >= t - .03) {
          const at = atClock(tt);
          if (MEL[pos] != null) fifeTone(at, MEL[pos], MEL_LEN[pos] * S.e8 * .92, .045);
          if (e === 0 || e === 4) bassNote(at, ROOTS[m][e / 4], S.e8 * 3.6);
          if (e === 0) boom(at, .16, 65, .3);
        }
        S.schedK++;
      }
    }
    // misses
    for (let i = S.ni; i < S.notes.length; i++) {
      const n = S.notes[i];
      if (n.t > t - GOOD) break;
      if (n.st === 0) {
        n.st = 2; n.ht = t; S.stats.miss++; S.combo = 0; S.meter = clamp(S.meter - 3.5, 0, 100);
        pop('Miss', S.sisX, 470, '#d9c7a6', 22, true);
        if (A) sour(A.currentTime);
      }
    }
    while (S.ni < S.notes.length && S.notes[S.ni].st !== 0) S.ni++;
    // spawns
    for (const s of S.spawns) if (!s.done && t >= S.origin + s.t) { s.done = true; spawnBoat(s.lane, s.boss); }
    S.meter = Math.max(0, S.meter - dt * 2);
    S.stats.maxMen = Math.max(S.stats.maxMen, Math.round(S.meter * 9.5));
  } else if (S.mode === 'title') {
    S.toy = Math.max(0, S.toy - dt * 10); S.meter = clamp(30 + Math.sin(t * .4) * 25 + S.toy, 0, 100);
  }

  // boats
  const R = ROUNDS[S.round], sl = laneOfSisters();
  for (const b of S.boats) {
    b.t += dt; b.shiver = Math.max(0, b.shiver - dt); b.alpha = Math.min(1, b.alpha + dt * 2);
    if (b.st === 'row' && S.mode === 'play') {
      const d = Math.abs(b.lane - sl), prox = d === 0 ? 1 : 0;
      b.fear = Math.min(.99, b.fear + dt * prox * S.meter / 100 * .014 / b.tough);
      b.p += dt / (R.travel * DIFFS[S.diff].travel * (b.boss ? 1.15 : 1)) * (1 - Math.min(b.fear, .95) * .55) * (S.meter < 15 ? 1.2 : 1);
      if (b.p >= 1) landBoat(b);
      if (Math.random() < dt * 14) { const q = boatXY(b), s = boatScale(b), f = (LANES[b.lane] - SHIP.x) >= 0 ? 1 : -1; S.parts.push({type: 'splash', x: q.x + f * 64 * s, y: q.y + 4 * s, vx: f * rand(10, 40) * s, vy: rand(-50, -20) * s, life: .5, max: .5, size: 1 + s * 1.4, c: '#fff'}); }
      if (Math.random() < dt * 8) { const q = boatXY(b), s = boatScale(b); S.parts.push({type: 'foam', x: q.x + rand(-40, 40) * s, y: q.y + 6 * s, vx: 0, vy: 0, life: 1, max: 1, size: 3 * s, c: '#fff'}); }
    } else if (b.st === 'flee') {
      b.p -= dt / 7;
      if (b.p < .12) b.alpha = Math.max(0, b.p / .12);
    } else if (b.st === 'landed') {
      b.landT += dt;
      if (b.landT > 4) b.alpha = Math.max(0, 1 - (b.landT - 4));
    }
  }
  S.boats = S.boats.filter(b => !((b.st === 'flee' && b.p <= .01) || (b.st === 'landed' && b.landT > 5) || (b.st === 'demo' && false)));

  // schooner fires
  for (const s of S.schooners) {
    if (!s.burnt) continue;
    s.burn += dt;
    const fierce = s.burn < 7;
    if (Math.random() < dt * (fierce ? 40 : 6)) S.parts.push({type: 'smoke', x: s.x + rand(-25, 25), y: s.y - rand(20, 50), vx: rand(5, 18), vy: rand(-30, -18), life: rand(2.5, 4), max: 4, size: rand(8, 16), c: '#3a3434'});
    if (fierce && Math.random() < dt * 60) S.parts.push({type: 'fire', x: s.x + rand(-34, 34), y: s.y - rand(0, 40), vx: rand(-8, 8), vy: rand(-70, -40), life: rand(.5, .9), max: .9, size: rand(6, 12), c: '#ffb040'});
    if (Math.random() < dt * (fierce ? 18 : 4)) S.parts.push({type: 'ember', x: s.x + rand(-30, 30), y: s.y - rand(10, 50), vx: rand(5, 30), vy: rand(-60, -25), life: rand(1.5, 3), max: 3, size: rand(1.2, 2.4), c: '#ffb050', ph: Math.random() * 6});
  }

  // cannon salute from the frigate
  if (t > S.nextCannon) {
    S.nextCannon = t + rand(10, 18);
    const side = Math.random() < .5 ? -1 : 1;
    for (let i = 0; i < 8; i++) S.parts.push({type: 'smoke', x: SHIP.x + rand(-50, 50), y: SHIP.y - 12, vx: side * rand(10, 30), vy: rand(-12, -4), life: rand(2.5, 4), max: 4, size: rand(5, 10), c: '#e8e2d8'});
    S.parts.push({type: 'flash', x: SHIP.x + rand(-40, 40), y: SHIP.y - 12, vx: 0, vy: 0, life: .15, max: .15, size: 18, c: '#fff2b0'});
    if (A) cannonSound(A.currentTime + .6);
  }

  // particles
  for (const p of S.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.type === 'splash') p.vy += 120 * dt; if (p.type === 'hat') { p.vy += 300 * dt; p.rot += p.vr * dt; } if (p.type === 'smoke') { p.size += dt * 9; p.vx += dt * 4; } }
  S.parts = S.parts.filter(p => p.life > 0);
  if (S.parts.length > 900) S.parts.splice(0, S.parts.length - 900);
  for (const r of S.rings) { r.r += dt * (r.big ? 520 : 380); r.life -= dt * 1.4; }
  S.rings = S.rings.filter(r => r.life > 0);
  for (const p of S.pops) { p.life -= dt; p.y -= dt * 34; }
  S.pops = S.pops.filter(p => p.life > 0);

  // round end
  if (S.mode === 'play') {
    const allSpawned = S.spawns.every(s => s.done);
    const active = S.boats.some(b => b.st === 'row');
    if (S.endT < 0 && allSpawned && !active) S.endT = t + 2.2;
    if (S.endT > 0 && t >= S.endT) endRound();
  }
}

function pop(text, x, y, c, size, judge) { if (judge) S.pops = S.pops.filter(p => !p.judge); S.pops.push({text, x, y, c, size, life: judge ? .7 : 1.4, judge}); }
function burst(x, y, c, n) { for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), v = rand(60, 220); S.parts.push({type: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(.3, .6), max: .6, size: rand(2, 4), c}); } }
