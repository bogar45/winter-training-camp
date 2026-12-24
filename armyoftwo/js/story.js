'use strict';
/* The Army of Two: story director. Plays the cutscenes (S.mode === 'story'): drives the camera,
   actors and captions on its own timeline, then hands control back through onDone.
   Hooks called by the engine:
     Story.play(id, onDone)              start a cutscene
     Story.update(dt)                    from update() while S.mode === 'story' (must set S.cam)
     Story.skip()                        on any key or tap during a cutscene
     Story.drawLayer(c, P, t, layer)     world space, inside the camera; layer = 'sea' | 'shore' | 'front'
     Story.drawOverlay(c, t)             screen space (1280x720), after the HUD */
const Story = {
  active: false, id: null, t: 0, len: 0, onDone: null,
  play(id, onDone) {
    hide(); S.mode = 'story'; this.active = true; this.id = id; this.t = 0; this.onDone = onDone || null;
    const sc = STORY_SCENES[id]; this.len = sc ? sc.len : 0;
    if (sc && sc.start) sc.start(this);
  },
  update(dt) {
    if (!this.active) return;
    this.t += dt;
    const sc = STORY_SCENES[this.id];
    if (sc && sc.update) sc.update(this, dt);
    if (this.t >= this.len) this.finish();
  },
  skip() { if (this.active) this.t = Math.max(this.t, this.len); },
  stop() { this.active = false; this.onDone = null; },
  finish() {
    if (!this.active) return;
    this.active = false; const f = this.onDone; this.onDone = null;
    if (f) f();
  },
  drawLayer(c, P, t, layer) {
    if (!this.active || S.mode !== 'story') return;
    const sc = STORY_SCENES[this.id];
    if (sc && sc.draw) sc.draw(this, c, P, t, layer);
  },
  drawOverlay(c, t) {
    if (!this.active || S.mode !== 'story') return;
    const sc = STORY_SCENES[this.id];
    if (sc && sc.captions) drawStoryCaptions(c, sc.captions, this.t);
    c.font = 'italic 17px "IM Fell English", Georgia'; c.fillStyle = '#4a2e14'; c.textAlign = 'center';
    c.fillText(touchUI() ? 'Tap anywhere to skip' : 'Press any key to skip', W / 2, H - 30);
  }
};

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
      if (layer === 'shore') { drawSister(c, 1160, 280, 0, t, .3); drawSister(c, 1216, 280, 1, t + .3, .3); }
    }
  }
};
