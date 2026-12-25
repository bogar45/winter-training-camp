'use strict';
/* The Army of Two: game logic: scaring, boats, the clock and the update step. Owner: W4 (controls, timing and audio).
   See aot/contracts.md B.1 and B.2 for update()'s hooks (Story.update, shipsUpdate, peopleUpdate) and the boat fields.
   Pop words of story moments come from STORY.text.pops (W6); Story.beat marks those moments for the director. */
// Where the sisters count as standing when they frighten the barges (C4, intent first): where they will be in 0.1 s,
// never past the dune they are running to, so a hit right after a move scares the lane the player chose.
function sistersAim() { const d = LANES[S.lane] - S.sisX; return S.sisX + Math.sign(d) * Math.min(Math.abs(d), Math.abs(S.sisV * .1)); }
function scare(power) {
  const xs = sistersAim();
  for (const b of S.boats) {
    if (b.st !== 'row' || b.story) continue;
    const u = (LANES[b.lane] - xs) / 234, prox = Math.max(.02, Math.exp(-u * u));   // 1 / .12 / .02 at 0 / 340 / 680 px
    b.fear += .04 * power * prox * (.5 + S.meter / 100 * .85) * DIFFS[S.diff].fear / b.tough;
    b.shiver = .3;
    if (b.fear >= 1) flee(b);
  }
}
let fled = 0;                                    // barges turned back this game (resetGame clears it)
// A barge turns back: st 'turn' for the .8 s flee turn (B.2; b.turnT counts from the moment she gave up), then 'flee'.
function flee(b) {
  b.st = 'turn'; b.turnT = 0; b.fear = 1; b.hats |= 1;
  S.stats.repelled++; S.score += 1000;
  S.stats.closest = Math.max(S.stats.closest, b.p);
  if (b.boss) { S.stats.boss = true; S.score += 3000; }
  const q = boatXY(b), s = boatScale(b), face = (LANES[b.lane] - SHIP.x) >= 0 ? 1 : -1;
  if (b.p > .85) { S.score += 500; S.stats.closeCalls++; pop('Close call! +500', q.x, q.y - 10, '#ffb070', 28); }
  S.focus = {x: q.x, y: q.y - 30, until: S.clock + 1.3};
  S.parts.push({type: 'hat', x: q.x - 54 * s * face, y: q.y - 36 * s, vx: rand(-50, 50), vy: -150 * s - 60, life: 1.5, max: 1.5, size: 10 * s, rot: 0, vr: rand(-9, 9), c: '#111'});
  for (let i = 0; i < 12; i++) S.parts.push({type: 'splash', x: q.x + rand(-50, 50) * s, y: q.y + 6 * s, vx: rand(-40, 40), vy: rand(-90, -30), life: .7, max: .7, size: 1.5 + s, c: '#fff'});
  const words = STORY.text.pops, first = fled === 0; fled++;
  const word = b.boss ? words.bossFlee : first ? words.firstFlee : words.flee[(fled - 2) % words.flee.length];
  pop(word, q.x, q.y - 70 * s, '#ffffff', word.length > 20 ? 30 : 34);
  if (b.boss) Story.beat('bossFlee', {x: q.x, y: q.y}); else if (first) Story.beat('firstFlee', {x: q.x, y: q.y});
  if (A) fanfare(A.currentTime + .05, [74, 79, 83]);
  for (let i = 0; i < 3; i++) S.rings.push({x: S.sisX, y: 520, r: 10 + i * 30, life: 1, lane: 2, big: true});
  for (const o of S.boats) {
    if (o === b || o.st !== 'row' || o.story) continue;
    const d = Math.abs(o.lane - b.lane);
    o.fear += (d === 0 ? .2 : d === 1 ? .12 : .06) / o.tough; o.shiver = .5;
    if (o.fear >= 1) { S.stats.panic++; flee(o); }
  }
}
function grandHuzzah() {
  if (S.mode !== 'play' || S.paused || S.meter < 99) return;
  S.meter = 0; S.huzzahT = 1.8; S.shake = 9; S.stats.huzzahs++;
  for (const b of S.boats) if (b.st === 'row' && !b.story) { b.fear += .34 / b.tough; b.shiver = .8; if (b.fear >= 1) flee(b); }
  for (let i = 0; i < 4; i++) S.rings.push({x: S.sisX, y: 520, r: 10 + i * 60, life: 1.3, lane: 2, big: true});
  pop('Grand Huzzah!', W / 2, 200, '#ffe08a', 60);
  if (A) { fanfare(A.currentTime, [67, 71, 74, 79, 83, 86]); for (let i = 0; i < 4; i++) noise(A.currentTime + i * .07, 1.1, 'bandpass', 600 + i * 260, 1.1, .2, .08); boom(A.currentTime, .4, 60, .5); }
}
// A boat's waterline center in world units: on its path from the warship to its lane, or (wx, wy) for a posed story boat.
function boatXY(b) {
  if (b.wx != null) return {x: b.wx, y: b.wy};
  const p = b.p, e = Math.pow(p, 1.15);
  return {x: lerp(SHIP.x + (b.lane - 1) * 46, LANES[b.lane] - 10, p), y: lerp(SHIP.y + 6, BEACH - 4, e)};
}
function boatScale(b) { return b.ws != null ? b.ws : .32 + .88 * Math.pow(b.p, 1.05); }
// A new boat at the warship, rowing (no side effects). kind 'barge' | 'launch' (the great launch, the round-3 boss).
// Story boats (N18) are made with it too, then given st: 'demo' and story: true.
function newBoat(lane, kind) {
  const launch = kind === 'launch';
  return {lane, p: 0, fear: 0, st: 'row', t: 0, shiver: 0, ph: Math.random() * 6, landT: 0, alpha: 0, boss: launch, tough: launch ? 1.9 : 1,
    kind: launch ? 'launch' : 'barge', yaw: 0, row: 1, sync: 1, hats: 0};
}
function spawnBoat(lane, boss) {
  S.boats.push(newBoat(lane, boss ? 'launch' : 'barge'));
  if (boss) {
    pop(STORY.text.pops.bossSpawn, SHIP.x, SHIP.y - 60, '#ffe08a', 34);
    S.focus = {x: SHIP.x, y: SHIP.y, until: S.clock + 1.6};
    Story.beat('bossSpawn', {x: SHIP.x, y: SHIP.y});
    if (A) boom(A.currentTime, .45, 55, .8);
  }
  const sx = SHIP.x + (lane - 1) * 30;
  for (let i = 0; i < 6; i++) S.parts.push({type: 'splash', x: sx + rand(-10, 10), y: SHIP.y + 6, vx: rand(-20, 20), vy: rand(-40, -15), life: .7, max: .7, size: 2, c: '#ffffff'});
}
function landBoat(b) {
  b.st = 'landed'; b.landT = 0; b.p = 1; b.row = 0;
  S.stats.landed++; S.combo = 0; S.shake = 14;
  // her own lane's vessel, or the nearest one still afloat
  let target = S.schooners[b.lane];
  if (target.burnt) { target = null; for (const s of S.schooners) if (!s.burnt && (!target || Math.abs(s.lane - b.lane) < Math.abs(target.lane - b.lane))) target = s; }
  if (target) { target.burnt = true; target.burnT = .001; target.burn = 1; }   // B.1: burnT seconds since ignition, burn 0..1
  pop(STORY.text.pops.landed, LANES[b.lane], 420, '#ff8a6a', 30);
  Story.beat('landed', {x: LANES[b.lane], y: 420});
  S.flash = .6;
  if (A) { whoosh(A.currentTime); boom(A.currentTime, .4, 60, .6); }
  let all = true; for (const s of S.schooners) if (!s.burnt) all = false;
  if (all) S.endT = S.clock + 3;
}
// C4: a puff of sand kicked up behind the sisters' heels as they set off (dir +1 = the puff goes to screen right).
function kickDust(x, dir) {
  // pale sand of the hour (the palettes' sand, half way to white), so the puff reads on the dune by day and at dusk;
  // y 584 is the dune face at the sisters' shins, where it shows over the front dune and its grass
  const pb = palBlend(), c = shade(mix(PALETTES[pb.a].sand, PALETTES[pb.b].sand, pb.f), .5);
  for (let i = 0; i < 10; i++) S.parts.push({type: 'dust', x: x + rand(-36, 30), y: 584 + rand(-6, 6), vx: dir * rand(30, 120) + rand(-15, 15), vy: rand(-40, -10), grav: 30, life: rand(.55, .9), max: .9, size: rand(5, 11), c});
}

// ---- the clock (B.1, controls-perf C2) ----
// frameTrust: false once a rAF timestamp lies in the future of performance.now() (a synthetic clock, as in the test
// tools, or an engine whose frame times use another time base). Then the game never follows the audio clock and
// judges input as it did before. wasHidden: the page was hidden since the last frame. holdT: how long the music has
// been missing in a round whose song clock runs (a resume takes a moment: the game waits for it, up to .5 s).
// pausedSeen: S.paused as the last frame saw it; resumeWait: after a pause, the game holds until the music runs again;
// resumeAt: the performance.now() time at which the picture moves again after the resume count-in (0 = none).
let frameTrust = true, frameNow = 0, frameFresh = false, wasHidden = false, holdT = 0, pausedSeen = false, resumeWait = false, resumeAt = 0;
document.addEventListener('visibilitychange', () => { if (document.hidden) wasHidden = true; });
// clockDt(raw, now): the game seconds to advance for a frame whose rAF interval was raw seconds, now its rAF
// timestamp; always in [0, .5]. During a round it follows the music: S.clock becomes the chart time that will be heard
// when this frame is seen, so the notes on screen, the band and the judging agree even when frames hitch, and the
// round never drifts. A stall is caught up at once (in sub-steps), and notes whose window closed during it are
// forgiven (S.graceUntil). The first frame after a hidden page (or a stall over 1 s) advances nothing.
function clockDt(raw, now) {
  const perf = performance.now();
  if (now > perf + 20) frameTrust = false;
  frameNow = now > 0 ? now : perf; frameFresh = true;
  Sync.sample(perf);
  if (!(raw > 0)) raw = 0;
  if (S.paused !== pausedSeen) { pausedSeen = S.paused; if (S.mode === 'play') pauseBand(S.paused); }
  if (wasHidden || raw > 1) { wasHidden = false; holdT = 0; return 0; }
  let dt = raw < .5 ? raw : .5;
  if (S.mode !== 'play' || S.paused) return dt;
  if (frameTrust && A) {
    if (resumeWait) {                                           // back from a pause: hold until the music runs again
      if (!Sync.ok && (holdT += raw) < .5) return 0;
      resumeWait = false; holdT = 0;
      if (Sync.ok) resumeCount(now);                            // (no music after .5 s: go on by frame time)
    }
    if (Sync.ok) {
      holdT = 0;
      if (S.songCtx0 == null) anchorSong(lastFrameTs);        // the music came (back): pick it up from the last frame
      const d = songAt(now + VIS_LAT) - S.clock;
      dt = d > 0 ? (d < .5 ? d : .5) : 0;
    } else if (S.songCtx0 != null) {
      if ((holdT += raw) < .5) dt = 0;                          // the music is starting again: wait for it
      else S.songCtx0 = null;                                   // no music: frame time, until it is back
    }
  }
  if (raw > .1 || dt > .1) S.graceUntil = S.clock + dt;
  return dt;
}
// Pause drops the band notes already queued (the context suspends a moment after the pause, and would play them, and
// carry the song on, when it resumes); resume schedules the band again from where the game stopped, on a new anchor,
// so the picture carries on exactly where it paused.
function pauseBand(paused) {
  if (paused) { stopBand(.03); S.songCtx0 = null; resumeAt = 0; return; }
  S.schedK = Math.max(0, Math.ceil((S.clock - S.origin) / S.e8 - 1e-6));
  resumeWait = frameTrust && !!A; holdT = 0;
}
// The resume count-in: the drummer strikes the two beats before the moment the game paused at, on the song's own beat
// grid, and the picture holds still until the song reaches that moment (clockDt advances nothing while the song clock
// is behind S.clock), so the player hears the tempo again before the notes move. Called once the music runs again.
function resumeCount(now) {
  const beat = S.e8 * 2, since = S.clock - S.origin, g = since > 0 ? since % beat : 0;   // seconds since the last beat
  const heard = Sync.heardCtx(now + VIS_LAT);
  S.songCtx0 = heard + 2 * beat + g + (S.origin - S.clock);
  newBandBus();
  stick(heard + beat, bandBus); stick(heard + 2 * beat, bandBus);
  for (const ct of S.countIn) if (ct > S.clock) stick(atSong(ct), bandBus);   // paused in the opening count-in
  resumeAt = now + VIS_LAT + (2 * beat + g) * 1000;
}
// Seconds until the picture moves again after a pause (0 when it is not holding), for a "Ready" cue on the HUD.
function resumeLeft() { const x = (resumeAt - performance.now()) / 1000; return x > 0 ? x : 0; }
// stepGame(dt): advance the game by dt in sub-steps of at most 1/30 s.
function stepGame(dt) {
  const n = Math.max(1, Math.ceil(dt * 30 - 1e-9)), h = dt / n;
  for (let i = 0; i < n; i++) update(h);
  if (frameFresh) { frameFresh = false; trackClock(frameNow, frameTrust); }
}

// The backing band, scheduled LOOK seconds ahead on the song clock (sample-exact, C2) into the round's band bus.
// Notes the music has already passed (after a stall) are skipped, never bunched up.
function scheduleBand(t) {
  if (resumeWait) return;                                       // no song clock yet: nothing can be placed right
  if (!bandBus) newBandBus();
  const live = songLive(), now = A.currentTime, k = live ? 0 : clockOff();
  while (S.origin + S.schedK * S.e8 < t + LOOK) {
    const tt = S.origin + S.schedK * S.e8, at = live ? atSong(tt) : tt + k;
    if (at > now + LOOK + .25) break;                         // the game ran ahead of the music (tests): wait for it
    const q = S.schedK++, pos = q % 64, e = q % 8, m = Math.floor(pos / 8);
    if (at < now + .002) continue;
    if (MEL[pos] != null) fifeTone(at, MEL[pos], MEL_LEN[pos] * S.e8 * .92, .045, bandBus);
    if (e === 0 || e === 4) bassNote(at, ROOTS[m][e / 4], S.e8 * 3.6, bandBus);
    if (e === 0) boom(at, .16, 65, .3, bandBus);
  }
}

function update(dt) {
  // 1.
  S.clock += dt;
  const t = S.clock;
  // 2. time of day: Story owns S.mix during scenes; otherwise ease toward S.mixTarget (R5 pre-warm) or the round's palette
  if (S.mode !== 'story') {
    const pre = S.mixTarget != null, tg = pre ? S.mixTarget : S.round;
    S.mix = lerp(S.mix, tg, 1 - Math.exp(-dt * (pre ? 1.5 : .6)));
    if (Math.abs(S.mix - tg) < .001) S.mix = tg;
  }
  // 3.
  updateSisters(dt);
  S.animF = Math.max(0, S.animF - dt * 6); S.animD = Math.max(0, S.animD - dt * 7);
  S.shake = Math.max(0, S.shake - dt * 30);
  S.flash = Math.max(0, S.flash - dt * .9); S.huzzahT = Math.max(0, S.huzzahT - dt);
  if (S.mode !== 'story') S.fog = Math.max(0, S.fog - dt / 16);
  // 4.
  sceneUpdate(dt); shipsUpdate(dt); peopleUpdate(dt);
  // 5. cutscenes drive their own camera, actors, boats and timeline
  if (S.mode === 'story') { Story.update(dt); const cam = Story.camera(); if (cam) S.cam = cam; }
  else {
    let tz = 1, tx = CX, ty = CY;
    if (S.focus && S.clock < S.focus.until) { tz = 1.09; tx = S.focus.x; ty = S.focus.y; }
    const k = 1 - Math.exp(-dt * 3.5);
    S.cam.z = lerp(S.cam.z, tz, k); S.cam.x = lerp(S.cam.x, tx, k); S.cam.y = lerp(S.cam.y, ty, k);
  }
  if (Math.random() < dt * 5) S.parts.push({type: 'mist', x: rand(0, W), y: BEACH - rand(0, 14), vx: rand(8, 22), vy: rand(-14, -6), life: rand(1.5, 3), max: 3, size: rand(1, 2.4), c: '#ffffff'});

  // 6. gameplay
  if (S.mode === 'play') {
    if (A) scheduleBand(t);
    // misses; a note whose window closed while the game stalled is forgiven (st 3: no sour note, the combo stays)
    for (let i = S.ni; i < S.notes.length; i++) {
      const n = S.notes[i];
      if (n.t > t - GOOD) break;
      if (n.st !== 0) continue;
      if (n.t + GOOD <= S.graceUntil) { n.st = 3; n.ht = t; continue; }
      n.st = 2; n.ht = t; S.stats.miss++; S.combo = 0; S.meter = clamp(S.meter - 3.5, 0, 100);
      pop('Miss', S.sisX, 470, '#d9c7a6', 22, true);
      if (A) sour(A.currentTime);
    }
    while (S.ni < S.notes.length && S.notes[S.ni].st !== 0) S.ni++;
    // spawns
    for (const s of S.spawns) if (!s.done && t >= S.origin + s.t) { s.done = true; spawnBoat(s.lane, s.boss); }
    S.meter = Math.max(0, S.meter - dt * 2);
    S.stats.maxMen = Math.max(S.stats.maxMen, Math.round(S.meter * 9.5));
  } else {
    // out of a round (its end, a quit from the pause card, a card): silence what the band had queued
    if (bandBus) stopBand(.3);
    S.songCtx0 = null;
    if (S.mode === 'title') { S.toy = Math.max(0, S.toy - dt * 10); S.meter = clamp(30 + Math.sin(t * .4) * 25 + S.toy, 0, 100); }
  }

  // boats (not in scenes: Story moves every boat while S.mode is 'story', narrative N18; story boats are its own)
  if (S.mode !== 'story') {
    const R = ROUNDS[S.round], creep = Layout.lane(sistersAim());
    let w = 0;
    for (const b of S.boats) {
      if (b.story) { S.boats[w++] = b; continue; }
      b.t += dt; b.shiver = Math.max(0, b.shiver - dt); b.alpha = Math.min(1, b.alpha + dt * 2);
      if (b.st === 'row' && S.mode === 'play') {
        b.fear = Math.min(.99, b.fear + dt * (b.lane === creep ? 1 : 0) * S.meter / 100 * .014 / b.tough);
        b.sync = 1 - .6 * b.fear;
        b.p += dt / (R.travel * DIFFS[S.diff].travel * (b.boss ? 1.15 : 1)) * (1 - Math.min(b.fear, .95) * .55) * (S.meter < 15 ? 1.2 : 1);
        if (b.p >= 1) landBoat(b);
        if (Math.random() < dt * 14) { const q = boatXY(b), s = boatScale(b), f = (LANES[b.lane] - SHIP.x) >= 0 ? 1 : -1; S.parts.push({type: 'splash', x: q.x + f * 64 * s, y: q.y + 4 * s, vx: f * rand(10, 40) * s, vy: rand(-50, -20) * s, life: .5, max: .5, size: 1 + s * 1.4, c: '#fff'}); }
        if (Math.random() < dt * 8) { const q = boatXY(b), s = boatScale(b); S.parts.push({type: 'foam', x: q.x + rand(-40, 40) * s, y: q.y + 6 * s, vx: 0, vy: 0, life: 1, max: 1, size: 3 * s, c: '#fff'}); }
      } else if (b.st === 'turn') {
        // the .8 s flee turn: oars backing water, she loses way and comes round
        b.turnT += dt; b.row = .35; b.sync = .4; b.p = Math.max(0, b.p - dt / 30);
        if (b.turnT >= .8) { b.st = 'flee'; b.row = 1; }
      } else if (b.st === 'flee') {
        b.turnT = (b.turnT || 0) + dt; b.sync = .55;
        b.p -= dt / 7;
        if (b.p < .12) b.alpha = Math.max(0, b.p / .12);
      } else if (b.st === 'landed') {
        b.landT += dt;
        if (b.landT > 4) b.alpha = Math.max(0, 1 - (b.landT - 4));
      }
      if (b.st !== 'demo') b.yaw = boatYaw(b);
      if ((b.st === 'flee' && b.p <= .01) || (b.st === 'landed' && b.landT > 5)) continue;
      S.boats[w++] = b;
    }
    S.boats.length = w;
  }

  // schooner fires (contracts.md B.3: W4's particles are the flames of the gameplay vessels; burn is their intensity)
  for (const s of S.schooners) {
    if (!s.burnt) continue;
    s.burnT = (s.burnT || 0) + dt;
    const fierce = s.burnT < 7;
    s.burn = fierce ? 1 : Math.max(.25, 1 - (s.burnT - 7) / 10);
    if (Math.random() < dt * (fierce ? 40 : 6)) S.parts.push({type: 'smoke', x: s.x + rand(-25, 25), y: s.y - rand(20, 50), vx: rand(5, 18), vy: rand(-30, -18), life: rand(2.5, 4), max: 4, size: rand(8, 16), c: '#3a3434'});
    if (fierce && Math.random() < dt * 60) S.parts.push({type: 'fire', x: s.x + rand(-34, 34), y: s.y - rand(0, 40), vx: rand(-8, 8), vy: rand(-70, -40), life: rand(.5, .9), max: .9, size: rand(6, 12), c: '#ffb040'});
    if (Math.random() < dt * (fierce ? 18 : 4)) S.parts.push({type: 'ember', x: s.x + rand(-30, 30), y: s.y - rand(10, 50), vx: rand(5, 30), vy: rand(-60, -25), life: rand(1.5, 3), max: 3, size: rand(1.2, 2.4), c: '#ffb050', ph: Math.random() * 6});
  }

  // 7. particles (B.3): grav px/s^2 (default by type: splash 120, hat 300, else 0), vr rad/s spins rot; compacted in
  // place (R4), keeping the newest 900
  const P = S.parts;
  let n = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    p.life -= dt;
    if (!(p.life > 0)) continue;
    p.x += p.vx * dt; p.y += p.vy * dt;
    const gv = p.grav != null ? p.grav : p.type === 'splash' ? 120 : p.type === 'hat' ? 300 : 0;
    if (gv) p.vy += gv * dt;
    if (p.vr) p.rot = (p.rot || 0) + p.vr * dt;
    if (p.type === 'smoke') { p.size += dt * 9; p.vx += dt * 4; }
    P[n++] = p;
  }
  if (n > 900) { const cut = n - 900; for (let i = 0; i < 900; i++) P[i] = P[i + cut]; n = 900; }
  P.length = n;
  n = 0;
  for (const r of S.rings) { r.r += dt * (r.big ? 520 : 380); r.life -= dt * 1.4; if (r.life > 0) S.rings[n++] = r; }
  S.rings.length = n;
  n = 0;
  for (const p of S.pops) { p.life -= dt; p.y -= dt * 34; if (p.life > 0) S.pops[n++] = p; }
  S.pops.length = n;

  // round end
  if (S.mode === 'play') {
    let allSpawned = true, active = false;
    for (const s of S.spawns) if (!s.done) allSpawned = false;
    for (const b of S.boats) if (b.st === 'row' && !b.story) active = true;
    if (S.endT < 0 && allSpawned && !active) S.endT = t + 2.2;
    if (S.endT > 0 && t >= S.endT) endRound();
  }
}

// A text pop in world space (drawn by W5). judge: a timing word, which replaces the previous one. Long words are
// kept inside the screen, and a word that would land on another one still showing (two barges turning back at once)
// goes a line higher.
function pop(text, x, y, c, size, judge) {
  if (judge) { let n = 0; for (const p of S.pops) if (!p.judge) S.pops[n++] = p; S.pops.length = n; }
  const half = text.length * size * .28;
  if (half * 2 < W - 20) x = clamp(x, half + 10, W - half - 10);
  if (!judge) for (let k = 0; k < 3; k++) {
    let hit = false;
    for (const p of S.pops) if (!p.judge && Math.abs(p.y - y) < (p.size + size) * .45 && Math.abs(p.x - x) < half + p.text.length * p.size * .28) { hit = true; break; }
    if (!hit) break;
    y -= size * 1.05;
  }
  S.pops.push({text, x, y, c, size, life: judge ? .7 : 1.4, judge});
}
function burst(x, y, c, n) { for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), v = rand(60, 220); S.parts.push({type: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(.3, .6), max: .6, size: rand(2, 4), c}); } }
