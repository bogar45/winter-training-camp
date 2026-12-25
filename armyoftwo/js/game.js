'use strict';
/* The Army of Two: game logic: scaring, boats, the clock and the update step. Owner: W4 (controls, timing and audio).
   See aot/contracts.md B.1 and B.2 for update()'s hooks (Story.update, shipsUpdate, peopleUpdate) and the boat fields.
   Pop words of story moments come from STORY.text.pops (W6); Story.beat marks those moments for the director. */
// Where the sisters count as standing when they frighten the barges (C4, intent first): where they will be in 0.1 s
// (the same spring as updateSisters, from where they are, how fast they run and the dune they are running to), never
// past that dune, so a hit right after a move scares the lane the player chose, even in the same frame as the move.
function sistersAim() {
  const target = LANES[S.lane], e = S.sisX - target;
  if (e === 0) return target;
  const w = SIS.w, z = SIS.z, wd = w * Math.sqrt(1 - z * z), h = .1, B = (S.sisV + z * w * e) / wd, lim = SIS.vmax * h;
  const nx = S.sisX + clamp(target + Math.exp(-z * w * h) * (e * Math.cos(wd * h) + B * Math.sin(wd * h)) - S.sisX, -lim, lim);
  return (nx - target) * e <= 0 ? target : nx;
}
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
// Fanfares on the song grid (AU3): the notes fall on 16ths of the song clock, the first on the next 16th at least 30 ms
// ahead, so none is scheduled in the past or off the beat (without the song clock: 16ths from 50 ms ahead); the last
// note is three 16ths long. One at a time: none starts within .6 s of the one before, nor before the last note of a
// longer one (fanfareUntil, AudioContext time), so a rout of several barges plays one. A fanfare that would start
// sooner is dropped, unless force (the Grand Huzzah's own): that one waits for the next 16th after fanfareUntil, and
// then holds back the flee fanfares it sets off.
let fanfareUntil = 0;
// The context time of the first 16th of the song grid at or after context time `from` (the song's eighths fall on
// S.songCtx0 + q * S.e8); off the song clock, `from` itself.
function grid16(from) { if (!songLive()) return from; const sx = S.e8 / 2; return S.songCtx0 + Math.ceil((from - S.songCtx0) / sx - 1e-6) * sx; }
function gridFanfare(notes, gain, force) {
  const now = A.currentTime, sx = S.e8 / 2, live = songLive(), n = notes.length;
  let from = now + (live ? .03 : .05);
  if (from < fanfareUntil) { if (!force) return; from = fanfareUntil; }
  const w0 = grid16(from);
  fanfareUntil = w0 + Math.max(.6, (n - 1) * sx);
  for (let k = 0; k < n; k++) fifeTone(w0 + k * sx, notes[k], k === n - 1 ? sx * 2.7 : sx * .9, gain);
}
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
  bark(word, q.x, word.length > 20 ? 30 : 34);
  if (b.boss) Story.beat('bossFlee', {x: q.x, y: q.y}); else if (first) Story.beat('firstFlee', {x: q.x, y: q.y});
  if (A) gridFanfare([86, 91, 95], .1);                         // an octave above the tune, under the player's fife
  for (let i = 0; i < 3; i++) S.rings.push({x: S.sisX, y: 520, r: 10 + i * 30, life: 1, lane: 2, big: true});
  for (const o of S.boats) {
    if (o === b || o.st !== 'row' || o.story) continue;
    const d = Math.abs(o.lane - b.lane);
    o.fear += (d === 0 ? .2 : d === 1 ? .12 : .06) / o.tough; o.shiver = .5;
    if (o.fear >= 1) { S.stats.panic++; flee(o); }
  }
}
// The militia meter loses x points (a miss, a stray press). Once full (99: the Grand Huzzah is ready) it stays ready
// until the player spends it, so a loss stops at 99 and the 'ready' call never flickers while the player plays on (CT3).
function meterLoss(x) { S.meter = S.meter >= 99 ? Math.max(99, S.meter - x) : clamp(S.meter - x, 0, 100); }
function grandHuzzah() {
  if (S.mode !== 'play' || S.paused || S.meter < 99) return;
  // the meter keeps 15 (the men stay; the barges do not speed up at once, nor does the HUD warn, CT4)
  S.meter = 15; S.huzzahT = 1.8; S.shake = 9; S.stats.huzzahs++;
  // its own fanfare first, so the barges it routs play none of theirs
  if (A) { gridFanfare([67, 71, 74, 79, 83, 86], .16, true); huzzahCheer(A.currentTime); boom(A.currentTime, .4, 60, .5); }
  for (const b of S.boats) if (b.st === 'row' && !b.story) { b.fear += .34 / b.tough; b.shiver = .8; if (b.fear >= 1) flee(b); }
  for (let i = 0; i < 4; i++) S.rings.push({x: S.sisX, y: 520, r: 10 + i * 60, life: 1.3, lane: 2, big: true});
  pop('Grand Huzzah!', W / 2, 280, '#ffe08a', 60);           // under the barks' line (BARK_Y), clear of the HUD
}
// A boat's waterline center in world units: on its path from the warship to its lane, or (wx, wy) for a posed story boat.
function boatXY(b) {
  if (b.wx != null) return {x: b.wx, y: b.wy};
  const p = b.p, e = Math.pow(p, 1.15);
  return {x: lerp(SHIP.x + (b.lane - 1) * 46, LANES[b.lane] - 10, p), y: lerp(SHIP.y + 6, BEACH - 4, e)};
}
function boatScale(b) { return b.ws != null ? b.ws : .32 + .88 * Math.pow(b.p, 1.05); }
// A new boat at the warship, rowing (no side effects). kind 'barge' (the default) | 'launch' (the great launch, the
// round-3 boss: boss and tougher) | 'cutter' (B.2: the smaller boat a story hoist may use). Story boats (N18) are made
// with it too, then given st: 'demo' and story: true.
function newBoat(lane, kind) {
  const launch = kind === 'launch';
  return {lane, p: 0, fear: 0, st: 'row', t: 0, shiver: 0, ph: Math.random() * 6, landT: 0, alpha: 0, boss: launch, tough: launch ? 1.9 : 1,
    kind: launch || kind === 'cutter' ? kind : 'barge', yaw: 0, row: 1, sync: 1, hats: 0};
}
function spawnBoat(lane, boss) {
  S.boats.push(newBoat(lane, boss ? 'launch' : 'barge'));
  if (boss) {
    bark(STORY.text.pops.bossSpawn, SHIP.x, 34);
    S.focus = {x: SHIP.x, y: SHIP.y, until: S.clock + 1.6};
    Story.beat('bossSpawn', {x: SHIP.x, y: SHIP.y});
    // the flagship's gun: the low boom, and what a phone's small speaker can play of it (the blast, the crack and the
    // long rumble rolling in after), loud enough there to be heard over the band (about -30 dB A through a 300 Hz
    // high-pass, as loud as the full-range cue)
    if (A) {
      const at = A.currentTime; boom(at, .45, 55, .8);
      noise(at, .5, 'lowpass', 950, .7, .9, .005); noise(at + .02, .22, 'bandpass', 2200, .8, .21, .004); noise(at + .18, 1.1, 'lowpass', 400, .6, .42, .09);
    }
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
  bark(STORY.text.pops.landed, LANES[b.lane], 30);
  Story.beat('landed', {x: LANES[b.lane], y: 420});
  S.flash = .6;
  if (A) { whoosh(A.currentTime); boom(A.currentTime, .4, 60, .6); }
  let all = true; for (const s of S.schooners) if (!s.burnt) all = false;
  if (all) S.endT = S.clock + 3;
}
// C4: a puff of sand kicked up behind the sisters' heels as they set off (dir +1 = the puff goes to screen right), at
// most one every .15 s (quick double presses and turnabouts raise one puff).
let dustT = -1;
function kickDust(x, dir) {
  if (Math.abs(S.clock - dustT) < .15) return;
  dustT = S.clock;
  // the sand of the hour, lightened (half way to white by day, a fifth at dusk, where a pale puff would read as a
  // smudge) and fainter at dusk (a longer max makes the particle's life / max alpha smaller without shortening it);
  // y 584 is the dune face at the sisters' shins, where it shows over the front dune and its grass
  const pb = palBlend(), dusk = lerp(PALETTES[pb.a].dusk, PALETTES[pb.b].dusk, pb.f);
  const c = shade(mix(PALETTES[pb.a].sand, PALETTES[pb.b].sand, pb.f), .5 - .3 * dusk), max = .9 / (1 - .5 * dusk);
  for (let i = 0; i < 10; i++) S.parts.push({type: 'dust', x: x + rand(-36, 30), y: 584 + rand(-6, 6), vx: dir * rand(30, 120) + rand(-15, 15), vy: rand(-40, -10), grav: 30, life: rand(.55, .9), max, size: rand(5, 11), c});
}

// ---- the clock (B.1, controls-perf C2) ----
// frameTrust: false once a rAF timestamp lies in the future of performance.now() (a synthetic clock, as in the test
// tools, or an engine whose frame times use another time base). Then the game never follows the audio clock and
// judges input as it did before; legacyClock does the same when the player's settings hold clock: 'legacy' (C2's way
// back to the old clock, read when a round starts). wasHidden: the page was hidden since the last frame. holdT: how
// long the music has been missing in a round whose song clock runs (a resume takes a moment: the game waits for it, up
// to .5 s). pausedSeen: S.paused as the last frame saw it; resumeWait: after a pause, the game holds until the music
// runs again; resumeEnd: the chart time at which the band comes back in after a pause (-1 = none); resumeTicks: the
// chart times of the resume count's strokes still to come. graceFrom, with S.graceUntil: the chart time a frozen
// picture skipped; graceOpen: the last frame that moved was frozen; clockBehind: the last frame's step was capped, so
// the picture is still catching up with the music. FREEZE_S: a frame this long (s) froze the picture.
let frameTrust = true, frameNow = 0, frameFresh = false, wasHidden = false, holdT = 0, pausedSeen = false, resumeWait = false;
let legacyClock = false, resumeEnd = -1, graceFrom = -1, graceOpen = false, clockBehind = false;
const resumeTicks = [], FREEZE_S = .3;
document.addEventListener('visibilitychange', () => { if (document.hidden) wasHidden = true; });
// A new round, a new game or leaving play: no resume pending, no frozen span.
function resetClockState() {
  resumeWait = false; holdT = 0; resumeEnd = -1; resumeTicks.length = 0; graceFrom = -1; graceOpen = false; clockBehind = false;
}
// clockDt(raw, now): the game seconds to advance for a frame whose rAF interval was raw seconds, now its rAF
// timestamp; always in [0, .5]. During a round it follows the music: S.clock becomes the chart time that will be heard
// when this frame is seen, so the notes on screen, the band and the judging agree even when frames hitch, and the
// round never drifts. A stall is caught up at once (in sub-steps of update). The first frame after a hidden page (or a
// stall over 1 s) advances nothing. A frozen picture (a frame of FREEZE_S or more, with the catch-up after it) marks
// the chart time it skipped (graceFrom to S.graceUntil): update forgives the notes whose whole window lay in it, which
// the player never saw. Slow but steady frames freeze nothing: their notes are judged and missed as usual.
function clockDt(raw, now) {
  const perf = performance.now();
  if (now > perf + 20) frameTrust = false;
  frameNow = now > 0 ? now : perf; frameFresh = true;
  Sync.sample(perf);
  if (!(raw > 0)) raw = 0;
  if (S.paused !== pausedSeen) { pausedSeen = S.paused; if (S.mode === 'play') pauseBand(S.paused); }
  if (wasHidden || raw > 1) { wasHidden = false; holdT = 0; return 0; }
  let dt = raw < .5 ? raw : .5, capped = false;
  if (S.mode !== 'play' || S.paused) { graceOpen = clockBehind = false; return dt; }
  if (frameTrust && A && !legacyClock) {
    if (resumeWait) {                                           // back from a pause: hold until the music runs again
      if (!Sync.ok && (holdT += raw) < .5) return 0;
      resumeWait = false; holdT = 0;
      if (Sync.ok) resumeCount(now);                            // (no music after .5 s: go on by frame time)
    }
    if (Sync.ok) {
      holdT = 0;
      if (S.songCtx0 == null) anchorSong(lastFrameTs);        // the music came (back): pick it up from the last frame
      const d = songAt(now + VIS_LAT) - S.clock;
      dt = d > 0 ? (d < .5 ? d : .5) : 0; capped = d > .5;
    } else if (S.songCtx0 != null) {
      if ((holdT += raw) < .5) dt = 0;                          // the music is starting again: wait for it
      else S.songCtx0 = null;                                   // no music: frame time, until it is back
    }
  }
  if (dt > 0) {
    const frozen = raw >= FREEZE_S || dt >= FREEZE_S || clockBehind;
    if (frozen) { if (!graceOpen) graceFrom = S.clock; S.graceUntil = S.clock + dt; }
    graceOpen = frozen; clockBehind = capped;
  }
  return dt;
}
// Pause drops the band notes already queued (the context suspends a moment after the pause, and would play them, and
// carry the song on, when it resumes); resume schedules the band again from where it stopped, after a count-in.
function pauseBand(paused) {
  if (paused) { stopBand(.03); S.songCtx0 = null; resumeWait = false; holdT = 0; resumeTicks.length = 0; return; }
  S.schedK = Math.max(0, Math.ceil((S.clock - S.origin) / S.e8 - 1e-6));
  resumeWait = frameTrust && !!A && !legacyClock; holdT = 0;
}
// The resume count-in, called once the music runs again: the chart waits while the world goes on. The music point M
// (where the band stopped: S.clock, or the end of a count-in that was itself paused) is moved later by L, with the
// notes still to play, the count-in times and the barges still to come, so the notes come up the highway again; the
// drummer strikes the two beats before M on the song's own beat grid (the first after a short lead, so it is never in
// the past however late the sound is), and the band comes back in at M. Rowing barges hold their way meanwhile (update).
function resumeCount(now) {
  const beat = S.e8 * 2, P = S.clock, M = Math.max(P, resumeEnd), since = M - S.origin, g = ((since % beat) + beat) % beat;
  const heard = Sync.heardCtx(now + VIS_LAT), lead = Math.max(.3, A.currentTime + .05 - heard), L = P + lead + beat + g - M;
  S.origin += L;
  for (let i = S.ni; i < S.notes.length; i++) S.notes[i].t += L;
  for (let i = 0; i < S.countIn.length; i++) S.countIn[i] += L;
  S.schedK = Math.max(0, Math.ceil((M + L - S.origin) / S.e8 - 1e-6));
  anchorSong(now);                                              // S.clock (P) is heard now; the first stroke after the lead
  newBandBus();
  const b1 = P + lead, b2 = b1 + beat;
  resumeTicks.length = 0; resumeTicks.push(b1, b2);
  stick(atSong(b1), bandBus); stick(atSong(b2), bandBus);
  for (const ct of S.countIn) if (ct > b2 + .01) { stick(atSong(ct), bandBus); resumeTicks.push(ct); }   // in the count-in
  resumeEnd = M + L;
}
// Seconds until the band comes back in after a pause (0 when no resume count-in is playing), for a "Ready" cue.
function resumeLeft() { const x = resumeEnd - S.clock; return S.mode === 'play' && !S.paused && resumeEnd >= 0 && x > 0 ? x : 0; }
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
    const q = S.schedK++;
    if (at >= now + .002) bandEighth(at, q, bandBus);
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

  // 6. gameplay; hold: a resume count-in is playing (the chart waits, rowing barges hold their way, the men keep heart)
  const hold = S.mode === 'play' && resumeEnd > t;
  if (S.mode === 'play') {
    if (A) scheduleBand(t);
    while (resumeTicks.length && t >= resumeTicks[0]) { resumeTicks.shift(); S.animD = 1; }   // the drummer counts in
    if (resumeEnd >= 0 && !hold) resumeEnd = -1;
    // misses: a note is missed once no tap could still be judged a hit (its window, the player's stored tap offset and
    // the frame's own latency all past). A note whose whole window lay in a frozen picture is forgiven (st 3: no sour
    // note, the combo stays).
    const late = GOOD + Math.max(0, Settings.inputOffset()) + VIS_LAT / 1000;
    // what a miss costs the militia meter and how fast it drains, per difficulty (contract note 12; defaults 3.5 and 2)
    const DF = DIFFS[S.diff] || DIFFS.recruit, missCost = DF.meterMiss != null ? DF.meterMiss : 3.5, drain = DF.meterDecay != null ? DF.meterDecay : 2;
    for (let i = S.ni; i < S.notes.length; i++) {
      const n = S.notes[i];
      if (n.t > t - late) break;
      if (n.st !== 0) continue;
      if (n.t - GOOD >= graceFrom && n.t + GOOD <= S.graceUntil) { n.st = 3; n.ht = t; continue; }
      n.st = 2; n.ht = t; S.stats.miss++; S.combo = 0; meterLoss(missCost);
      pop('Miss', S.sisX, JUDGE_Y, '#d9c7a6', 22, true);
      if (A) sour(songLive() ? grid16(A.currentTime + .03) : A.currentTime);   // on the next 16th of the tune
    }
    while (S.ni < S.notes.length && S.notes[S.ni].st !== 0) S.ni++;
    // spawns
    for (const s of S.spawns) if (!s.done && t >= S.origin + s.t) { s.done = true; spawnBoat(s.lane, s.boss); }
    // a full meter holds (meterLoss), and none drains while the Grand Huzzah rings (S.huzzahT)
    if (!hold && S.meter < 99 && !(S.huzzahT > 0)) S.meter = Math.max(0, S.meter - dt * drain);
    S.stats.maxMen = Math.max(S.stats.maxMen, Math.round(S.meter * 9.5));
  } else {
    // out of a round (its end, a quit from the pause card, a card): silence what the band had queued
    if (bandBus) stopBand(.3);
    S.songCtx0 = null; resetClockState();
    if (S.mode === 'title') { S.toy = Math.max(0, S.toy - dt * 10); S.meter = clamp(30 + Math.sin(t * .4) * 25 + S.toy, 0, 100); }
  }

  // boats (not in scenes: Story moves every boat while S.mode is 'story', narrative N18; story boats are its own)
  if (S.mode !== 'story') {
    const R = ROUNDS[S.round], creep = Layout.lane(sistersAim());
    let w = 0;
    for (const b of S.boats) {
      if (b.story) { S.boats[w++] = b; continue; }
      b.t += dt; b.shiver = Math.max(0, b.shiver - dt); b.alpha = Math.min(1, b.alpha + dt * 2);
      if (b.st === 'row' && S.mode === 'play' && !hold) {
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

  // schooner fires (contracts.md B.3: W4's particles are the flames of the gameplay vessels; burn is their intensity).
  // After a defeat (every vessel burnt and the round over: the defeat scene and its card, until resetGame) each hulk
  // keeps sending up a tall dark column that leans with the wind and rises above the card: 12 large puffs a second,
  // each with its own lobes (ph). (32 smaller ones, a burn .8 fire's rate, drew the same column for three times the
  // cost.) burn itself keeps its decay (B.3), so the hulls and the glow do not change.
  let ruin = S.mode !== 'play' && S.schooners.length > 0;
  for (const s of S.schooners) if (!s.burnt) ruin = false;
  for (const s of S.schooners) {
    if (!s.burnt) continue;
    s.burnT = (s.burnT || 0) + dt;
    const fierce = s.burnT < 7;
    s.burn = fierce ? 1 : Math.max(.25, 1 - (s.burnT - 7) / 10);
    if (ruin) { if (Math.random() < dt * 12) S.parts.push({type: 'smoke', x: s.x + rand(-14, 14), y: s.y - rand(20, 45), vx: rand(8, 22), vy: rand(-95, -72), life: rand(5.5, 6.5), max: 6.5, size: rand(13, 19), grow: 7, c: '#3a3434', ph: Math.random()}); }
    else if (Math.random() < dt * (fierce ? 40 : 6)) S.parts.push({type: 'smoke', x: s.x + rand(-25, 25), y: s.y - rand(20, 50), vx: rand(5, 18), vy: rand(-30, -18), life: rand(2.5, 4), max: 4, size: rand(8, 16), c: '#3a3434'});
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
    // smoke swells by p.grow px/s when the spawner sets it (B.3), else 9 px/s and drifts downwind (+4 px/s per s)
    if (p.type === 'smoke') { p.size += dt * (p.grow != null ? p.grow : 9); if (p.grow == null) p.vx += dt * 4; }
    P[n++] = p;
  }
  if (n > 900) { const cut = n - 900; for (let i = 0; i < 900; i++) P[i] = P[i + cut]; n = 900; }
  P.length = n;
  n = 0;
  for (const r of S.rings) { r.r += dt * (r.big ? 520 : 380); r.life -= dt * 1.4; if (r.life > 0) S.rings[n++] = r; }
  S.rings.length = n;
  n = 0;
  for (const p of S.pops) { p.life -= dt; p.y -= dt * (p.rise != null ? p.rise : 34); if (p.life > 0) S.pops[n++] = p; }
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

// A text pop in world space (drawn by W5), rising 34 px/s. judge: a timing word, which replaces the previous one,
// lasts .7 s and rises only 3 px/s; any other stays long enough to read (about 14 characters a second, 1.4 to 3.2 s).
// Long words are kept inside the screen, and a word that would land on another one still showing (two barges turning
// back at once) moves a line away: up, or down for a bark. It never moves up past y 110 + size (under the HUD panels):
// it goes down instead. bark (optional): a story line (bark()), which rises only 8 px/s and carries p.bark (B.3).
// The timing words show at JUDGE_Y (the text's alphabetic baseline): their letters (up to 22 px tall at size 30) fit
// between the lowest pixels of a barge about to land (y 490 at p .93) and the sisters' heads (y 514).
function pop(text, x, y, c, size, judge, bark) {
  if (judge) { let n = 0; for (const p of S.pops) if (!p.judge) S.pops[n++] = p; S.pops.length = n; }
  const half = text.length * size * .28;
  if (bark) x = half * 2 < BARK_X1 - BARK_X0 ? clamp(x, BARK_X0 + half, BARK_X1 - half) : W / 2;
  else if (half * 2 < W - 20) x = clamp(x, half + 10, W - half - 10);
  let dir = bark ? 1.1 : -1.05;
  if (!judge) for (let k = 0; k < 3; k++) {
    let hit = false;
    for (const p of S.pops) if (!p.judge && Math.abs(p.y - y) < (p.size + size) * .45 && Math.abs(p.x - x) < half + p.text.length * p.size * .28) { hit = true; break; }
    if (!hit) break;
    if (dir < 0 && y + dir * size < 110 + size) dir = 1.05;
    y += dir * size;
  }
  S.pops.push({text, x, y, c, size, life: judge ? .7 : clamp(.8 + .07 * text.length, 1.4, 3.2), judge, rise: bark ? 8 : judge ? 3 : 34, bark: bark === true});
}
const JUDGE_Y = 513;
// A story bark (narrative 3.4, the words from STORY.text.pops): in the band of sky under the HUD at the moment's x, not
// over the warship, in dark ink at every hour (the HUD lays a parchment ribbon under p.bark pops). BARK_Y is world y:
// under a focus zoom (1.09, camera clamped) its line still lies between the HUD panels and the warship's hull; x within
// BARK_X0 .. BARK_X1 stays on screen under that zoom.
const BARK_Y = 165, BARK_X0 = 110, BARK_X1 = 1170;
function bark(text, x, size) { pop(text, x, BARK_Y, '#2b1a0c', size, false, true); }
function burst(x, y, c, n) { for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), v = rand(60, 220); S.parts.push({type: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(.3, .6), max: .6, size: rand(2, 4), c}); } }
