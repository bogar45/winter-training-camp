'use strict';
/* The Army of Two: story director. Owner: W6 (story, text and screens).
   Plays the cutscenes (S.mode === 'story'): drives the camera, actors, captions and sounds on its own timeline, then
   hands control back through onDone. The API below is a contract (aot/contracts.md B.9):
     Story.play(id, onDone)            start scene id (abandons a scene already playing, without calling its onDone)
     Story.update(dt)                  from update() every step while S.mode === 'story' (owns S.mix and every boat then)
     Story.camera()                    the scene camera {x, y, z} for this step, or null (update() then keeps S.cam)
     Story.skip(key)                   a key (KeyboardEvent.key) or 'pointer' during a scene
     Story.stop()                      abandon the scene without calling onDone
     Story.active, Story.scenes        whether a scene plays; the scenes by id, each with .len (seconds)
     Story.hides(name)                 true when the shot hides that game layer (render.js)
     Story.view()                      'world' | 'map' | 'chapter' | 'card1870'
     Story.drawView(c, P, t, view)     a full-card view in place of world layers 1-20 (inside the camera)
     Story.drawLayer(c, P, t, band)    world space, inside the camera; band 'sea' | 'point' | 'harbor' | 'dune' | 'ridge' |
                                       'front' (contracts.md B.5.2: where each is drawn)
     Story.drawPost(c, P, t)           screen space over the scene area (0..W x 0..HW_Y), after layer 21
     Story.drawOverlay(c, t)           screen space (1280 x 720), after the HUD
     Story.beat(name, data)            a story moment during play (no clock or music change); stub: nothing
     Story.seek(t)                     test hook: run the playing scene forward to time t (seconds)
   This stub still plays the old 11.5 s prologue, exactly as before; W6 replaces it with STORY (story-data.js). */
const Story = {
  active: false, id: null, t: 0, len: 0, onDone: null, rate: 1,
  play(id, onDone) {
    hide(); S.mode = 'story'; this.active = true; this.id = id; this.t = 0; this.onDone = onDone || null;
    const sc = STORY_SCENES[id]; this.len = sc ? sc.len : 0;
    if (sc && sc.start) sc.start(this);
  },
  update(dt) {
    // stub: update() used to ease S.mix and move the boats in every mode; scenes own both now (narrative 2.0, N18)
    S.mix = lerp(S.mix, S.round, 1 - Math.exp(-dt * .6));
    if (Math.abs(S.mix - S.round) < .001) S.mix = S.round;
    if (this.active) {
      this.t += dt;
      const sc = STORY_SCENES[this.id];
      if (sc && sc.update) sc.update(this, dt);
      if (this.t >= this.len) this.finish();
    }
    if (S.mode === 'story') storyBoatsStub(dt);
  },
  camera() { return null; },
  seek(t) { while (this.active && this.t < t) update(1 / 60); },
  skip(key) { if (this.active) this.t = Math.max(this.t, this.len); },
  stop() { this.active = false; this.onDone = null; },
  finish() {
    if (!this.active) return;
    this.active = false; const f = this.onDone; this.onDone = null;
    if (f) f();
  },
  hides(name) { return S.mode === 'story' && name === 'gameSisters'; },
  view() { return 'world'; },
  drawView(c, P, t, view) {},
  drawLayer(c, P, t, layer) {
    if (!this.active || S.mode !== 'story') return;
    const sc = STORY_SCENES[this.id];
    if (sc && sc.draw) sc.draw(this, c, P, t, layer);
  },
  drawPost(c, P, t) {},
  drawOverlay(c, t) {
    if (!this.active || S.mode !== 'story') return;
    const sc = STORY_SCENES[this.id];
    if (sc && sc.captions) drawStoryCaptions(c, sc.captions, this.t);
    c.font = 'italic 17px "IM Fell English", Georgia'; c.fillStyle = '#4a2e14'; c.textAlign = 'center';
    c.fillText(touchUI() ? 'Tap anywhere to skip' : 'Press any key to skip', W / 2, H - 30);
  },
  beat(name, data) {}
};

// Stub only: the boat update that game.js ran in scenes before Story owned the boats (kept so nothing changes).
function storyBoatsStub(dt) {
  for (const b of S.boats) {
    b.t += dt; b.shiver = Math.max(0, b.shiver - dt); b.alpha = Math.min(1, b.alpha + dt * 2);
    if (b.st === 'flee') { b.p -= dt / 7; if (b.p < .12) b.alpha = Math.max(0, b.p / .12); }
    else if (b.st === 'landed') { b.landT += dt; if (b.landT > 4) b.alpha = Math.max(0, 1 - (b.landT - 4)); }
  }
  S.boats = S.boats.filter(b => !((b.st === 'flee' && b.p <= .01) || (b.st === 'landed' && b.landT > 5)));
}

function drawStoryCaptions(c, lines, it) {
  for (const [a, b, txt] of lines) {
    if (it < a || it > b) continue;
    c.globalAlpha = clamp(Math.min((it - a) / .5, (b - it) / .5), 0, 1);
    c.font = 'italic 30px "IM Fell English", Georgia'; c.textAlign = 'center';
    const w = c.measureText(txt).width + 60;
    c.fillStyle = 'rgba(244,231,198,.92)'; rr(c, W / 2 - w / 2, 520, w, 54, 6); c.fill();
    c.strokeStyle = 'rgba(90,58,30,.7)'; c.lineWidth = 1.5; rr(c, W / 2 - w / 2 + 3, 523, w - 6, 48, 4); c.stroke();
    c.fillStyle = '#2a1a0e'; c.fillText(txt, W / 2, 556);
    c.globalAlpha = 1;
  }
}

/* The cutscenes. Each: {len, start(st), update(st, dt), draw(st, c, P, t, layer), captions: [[from, to, text]]} */
const STORY_SCENES = {
  prologue: {
    len: 11.5,
    captions: [[.4, 3.8, 'Scituate Light · September 1814'],
    [3.9, 7.2, 'Rebecca and Abigail Bates keep watch from the lantern gallery…'],
    [7.3, 11.5, 'A British warship. And she is lowering her barges.']],
    start() { S.boats = []; S.fog = .9; S.cam = {x: 1150, y: 272, z: 2.6}; S.nextCannon = S.clock + 7.4; },
    update(st, dt) {
      if (st.t > 6.6 && !S.boats.length) for (const l of [0, 2]) { spawnBoat(l); S.boats[S.boats.length - 1].st = 'demo'; }
      for (const b of S.boats) if (b.st === 'demo') b.p = Math.min(.25, b.p + dt * .02);
      const k = easeIO(clamp(st.t / 9.5, 0, 1));
      S.cam = {x: lerp(1150, CX, k), y: lerp(272, CY, k), z: lerp(2.6, 1, k)};
    },
    draw(st, c, P, t, layer) {
      if (layer === 'dune') { drawSister(c, P, t, 'rebecca', {x: 1160, y: 280, sc: .3}); drawSister(c, P, t + .3, 'abigail', {x: 1216, y: 280, sc: .3}); }
    }
  }
};
Story.scenes = STORY_SCENES;
