'use strict';
/* The Army of Two: player settings, the settings card, drum tuning and auto-tune. Owner: W4 (controls, timing, audio).
   Contract: aot/contracts.md B.12. Stored as JSON under 'armyoftwo.settings'; only the keys the player has set are
   stored, so the others keep following DEF (reducedMotion follows the system setting until the player changes it).
   inputOffset(): seconds subtracted from input times (+ = the player's taps arrive late).
   audioOffset(): seconds of output latency the device does not report (+ = sounds are scheduled that much earlier).
   The cards use W6's show() and the parchment card of index.html, with a few rules of their own (injected once).
   Tuning the drum (controls-perf C3) runs in S.mode 'calibrate' and hands the mode back when it ends: sixteen stick
   strokes 0.6 s apart, the player taps along, and the median error of the taps after the first four becomes the tap
   offset; a second, silent pass with a flashing drum measures what the eye sees, and the difference between the two
   is the sound's own delay (wireless headphones). autoTune() nudges the tap offset between rounds from real hits. */
const Settings = {
  DEF: {inputOffsetMs: 0, audioOffsetMs: 0, volume: 1, quality: 'auto', storyRate: 1,
    reducedMotion: (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })()},
  KEY: 'armyoftwo.settings',
  WIRELESS: 'Wireless headphones add a small delay, and the game allows for it. For the crispest drumming, play through the speaker.',
  v: null,
  load() { if (!this.v) this.v = Object.assign({}, this.DEF, store.get(this.KEY, {})); return this.v; },
  // a stored value of the wrong type (an old or hand-edited save) reads as the default
  get(k) { const v = this.load()[k], d = this.DEF[k]; return v == null || typeof v !== typeof d ? d : v; },
  set(k, val) {
    this.load()[k] = val;
    let o = store.get(this.KEY, {}); if (!o || typeof o !== 'object') o = {};
    o[k] = val; store.set(this.KEY, o);                         // only keys the player has set are stored
    if (k === 'volume') applyVolume();
    if (k === 'audioOffsetMs') S.songCtx0 = null;               // the song clock picks up the new offset next frame
  },
  inputOffset() { return clamp(this.get('inputOffsetMs'), -250, 250) / 1000; },
  audioOffset() { return clamp(this.get('audioOffsetMs'), -100, 400) / 1000; },
  get offset() { return this.inputOffset(); },
  set offset(sec) { this.set('inputOffsetMs', sec * 1000); },
  median(a) { const b = a.slice().sort((x, y) => x - y), n = b.length; return !n ? 0 : n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; },
  ms(x) { x = Math.round(x); return (x > 0 ? '+' : x < 0 ? '\u2212' : '') + Math.abs(x) + ' ms'; },
  wireless() { return !!A && (A.outputLatency || 0) + (A.baseLatency || 0) > .08; },

  // The title card's way in (screens.js maps data-act="settings" to Settings.open(titleScreen)). It sits in the card's
  // top corner, so it shows even when the card is taller than the screen and scrolls; on narrow screens it falls back
  // into the flow under the start button.
  titleButton() { this.style(); return '<button class="setlink corner" data-act="settings">Settings</button>'; },

  // The settings card; back() returns to the card that opened it.
  open(back) {
    this.style();
    const re = () => this.open(back), io = this.get('inputOffsetMs'), ao = this.get('audioOffsetMs'), vol = Math.round(this.get('volume') * 100);
    const rate = this.get('storyRate'), rm = this.get('reducedMotion'), q = this.get('quality');
    const pill = (act, on, label) => `<button class="pill${on ? ' on' : ''}" data-act="${act}">${label}</button>`;
    const nudge = (act, sign, label) => `<button class="nudge" data-act="${act}" aria-label="${label}">${sign}</button>`;
    const put = (k, v) => () => { this.set(k, v); re(); };
    show(`<h2>Settings</h2><div class="sub set-sub">Set the fife and drum to suit you</div><div class="rule set-rule"></div>
      <div class="set">
        <b>Volume</b><input type="range" min="0" max="100" step="5" value="${vol}" data-set="volume" aria-label="Volume"><span class="v" data-v="volume">${vol}%</span>
        <b>Tap timing</b><span class="row">${nudge('in_dn', '\u2212', 'Taps judged later')}${nudge('in_up', '+', 'Taps judged earlier')}</span><span class="v">${this.ms(io)}</span>
        <b>Sound timing</b><span class="row">${nudge('au_dn', '\u2212', 'Sound later')}${nudge('au_up', '+', 'Sound earlier')}</span><span class="v">${this.ms(ao)}</span>
        <b>Story pace</b><span class="row">${pill('rate_n', rate !== .8, 'Normal')}${pill('rate_s', rate === .8, 'Slower')}</span><span></span>
        <b>Motion</b><span class="row">${pill('rm_0', !rm, 'Full')}${pill('rm_1', rm, 'Gentle')}</span><span></span>
        <b>Detail</b><span class="row">${pill('q_auto', q === 'auto', 'Auto')}${pill('q_high', q === 'high', 'High')}${pill('q_low', q === 'low', 'Low')}</span><span></span>
      </div>
      <p class="small set-help">If the game calls your taps late when they felt right, press + by Tap timing; if it calls them early, press \u2212. If the music lags behind the notes (wireless headphones), press + by Sound timing. Or tune your drum, and the drummer sets both for you.</p>
      ${this.wireless() ? `<p class="small">${this.WIRELESS}</p>` : ''}
      <button class="btn" data-act="done">Done</button><button class="btn alt" data-act="tune">Tune Your Drum</button>
      <div class="set-reset"><button class="setlink" data-act="reset"><span class="set-long">Put everything back as it was</span><span class="set-short">Put it all back</span></button></div>`,
      {done: () => back(), tune: () => this.calibrate(re),
       in_dn: put('inputOffsetMs', clamp(io - 5, -250, 250)), in_up: put('inputOffsetMs', clamp(io + 5, -250, 250)),
       au_dn: put('audioOffsetMs', clamp(ao - 10, -100, 400)), au_up: put('audioOffsetMs', clamp(ao + 10, -100, 400)),
       rate_n: put('storyRate', 1), rate_s: put('storyRate', .8), rm_0: put('reducedMotion', false), rm_1: put('reducedMotion', true),
       q_auto: put('quality', 'auto'), q_high: put('quality', 'high'), q_low: put('quality', 'low'),
       reset: () => { store.set(this.KEY, {}); this.v = null; applyVolume(); S.songCtx0 = null; re(); }});
    const r = card.querySelector('[data-set=volume]'), lab = card.querySelector('[data-v=volume]');
    if (r) {
      r.addEventListener('input', () => { this.set('volume', +r.value / 100); if (lab) lab.textContent = r.value + '%'; });
      r.addEventListener('change', () => { initAudio(); if (A) snare(A.currentTime + .02, .3); });   // hear the new level
    }
  },

  // ---- tuning the drum (controls-perf C3) ----
  cal: null,          // the pass in progress: {pass 'sound' | 'sight', back, prev mode, n, gap, taps, c0, p0, shown, bus, ...}
  tuned: null,        // {sound}: the last sound pass's median error, for the sight pass
  calibrate(back) {
    this.style(); this.calStop();
    show(`<h2>Tune Your Drum</h2><div class="sub">As a drummer does before muster</div><div class="rule"></div>
      <p>The drummer will beat sixteen strokes. Tap along with every stroke you hear: ${touchUI() ? 'tap the drum' : 'press <kbd>J</kbd> or the <kbd>Space</kbd> bar, or click the drum'}. The first few strokes are only for finding the beat.</p>
      ${this.wireless() ? `<p class="small">${this.WIRELESS}</p>` : ''}
      <button class="btn" data-act="begin">Begin</button><button class="btn alt" data-act="back">Back</button>`,
      {begin: () => this.calRun('sound', back), back: () => back()});
  },
  calRun(pass, back) {
    this.calStop();
    if (pass === 'sound' && !master) {
      show(`<h2>Tune Your Drum</h2><div class="rule"></div><p>This device gives the game no sound, so the drum cannot be tuned by ear.</p><button class="btn" data-act="back">Back</button>`, {back: () => back()});
      return;
    }
    if (A && A.state !== 'running') quietly(A.resume());
    if (S.mode === 'play') { stopBand(.02); S.songCtx0 = null; }           // from the pause card: no queued band notes
    const N = 16, gap = .6, lead = 1.2;
    const c = this.cal = {pass, back, prev: S.mode, n: N, gap, taps: [], c0: 0, p0: 0, shown: [], bus: null, timer: 0, hitT: 0, lit: -1, live: true};
    S.mode = 'calibrate';
    show(`<h2>${pass === 'sound' ? 'Listen\u2026' : 'Watch the Drum\u2026'}</h2>
      <div class="sub">${pass === 'sound' ? 'Tap with each stroke of the sticks' : 'No sound this time: tap each time the drum flashes'}</div>
      <div class="tune-pad" data-pad></div><div class="dots">${'<i></i>'.repeat(N)}</div>
      <button class="btn alt" data-act="stop">Stop</button>`, {stop: () => { this.calStop(); back(); }});
    const pad = card.querySelector('[data-pad]'), dots = card.querySelectorAll('.dots i');
    if (pad) pad.addEventListener('pointerdown', e => { e.preventDefault(); this.calTap(e); });
    if (pass === 'sound') {
      c.bus = A.createGain(); c.bus.connect(master);
      c.c0 = A.currentTime + lead;
      for (let i = 0; i < N; i++) { const at = c.c0 + i * gap; stick(at, c.bus); if (i % 4 === 0) boom(at, .1, 90, .12, c.bus); }
    } else c.p0 = performance.now() + lead * 1000;
    // the progress dots, and the sight pass's flashes (each shown for about 110 ms; when it reached the screen is kept)
    const tick = ts => {
      if (this.cal !== c) return;
      const k = pass === 'sound' ? (Sync.off != null ? (performance.now() / 1000 + Sync.off - c.c0) / gap : -1) : (ts + VIS_LAT - c.p0) / (gap * 1000);
      const i = Math.floor(k);
      if (i !== c.lit) { c.lit = i; for (let j = 0; j < dots.length; j++) dots[j].classList.toggle('on', j <= i); }
      if (pass === 'sight' && pad) {
        const on = i >= 0 && i < N && k - i < .18;
        if (on && c.shown[i] == null) c.shown[i] = ts + VIS_LAT;
        pad.classList.toggle('flash', on);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    c.timer = setTimeout(() => this.calDone(), (lead + N * gap + .4) * 1000);
  },
  // A tap (key or pointer): its error against the nearest stroke, as heard (sound) or as shown (sight). Strokes 1-4
  // are for finding the beat and do not count.
  calTap(e) {
    const c = this.cal; if (!c) return;
    const pad = card.querySelector('[data-pad]');
    if (pad) { pad.classList.add('hit'); clearTimeout(c.hitT); c.hitT = setTimeout(() => pad.classList.remove('hit'), 90); }
    const ts = eventTime(e);
    if (c.pass === 'sound') {
      if (Sync.off == null) return;
      const heard = ts / 1000 + Sync.off, i = clamp(Math.round((heard - c.c0) / c.gap), 0, c.n - 1);
      if (i >= 4) c.taps.push(heard - (c.c0 + i * c.gap));
    } else {
      const i = clamp(Math.round((ts - c.p0) / (c.gap * 1000)), 0, c.n - 1), seen = c.shown[i];
      if (i >= 4 && seen != null) c.taps.push((ts - seen) / 1000);
    }
  },
  calKey(e) {
    if (e.code === 'Escape') { e.preventDefault(); const c = this.calStop(); if (c) c.back(); return; }
    if (e.code === 'KeyJ' || e.code === 'KeyK' || e.code === 'KeyF' || e.code === 'KeyD' || e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); this.calTap(e); }
  },
  // Ends a pass (finished or abandoned): its strokes stop, and S.mode goes back to what it was. Returns the pass.
  calStop() {
    const c = this.cal; this.cal = null;
    if (c) {
      clearTimeout(c.timer); clearTimeout(c.hitT);
      const b = c.bus;
      if (b) { if (A && A.state === 'running') { b.gain.setTargetAtTime(0, A.currentTime, .02); setTimeout(() => b.disconnect(), 300); } else b.disconnect(); }
    }
    if (S.mode === 'calibrate') S.mode = c ? c.prev : 'title';
    return c;
  },
  calDone() {
    const c = this.calStop(); if (!c) return;
    const back = c.back, again = () => this.calRun(c.pass, back), errs = c.taps.filter(x => Math.abs(x) <= .25);
    if (errs.length < 6) {
      show(`<h2>Tune Your Drum</h2><div class="rule"></div><p>The drummer could not ${c.pass === 'sound' ? 'hear' : 'see'} enough taps to tune by. Try again, and tap with every stroke.</p>
        <button class="btn" data-act="again">Try Again</button><button class="btn alt" data-act="back">Back</button>`, {again, back: () => back()});
      return;
    }
    const m = Math.round(this.median(errs) * 1000), when = (x, what) => Math.abs(x) < 8 ? `right with the ${what}` : `${Math.abs(x)} ms ${x > 0 ? 'after' : 'before'} the ${what}`;
    if (c.pass === 'sound') {
      this.tuned = {sound: m};
      show(`<h2>Well Struck!</h2><div class="rule"></div><p>Your taps came ${when(m, 'sticks')}. Keep it, and the game will allow for that from now on.</p>
        <p class="small">You can also tune by sight: the drum flashes without a sound, and the difference shows how late the sound reaches you (wireless headphones).</p>
        <button class="btn" data-act="keep">Keep It</button><button class="btn alt" data-act="sight">Tune by Sight Too</button>
        <div><button class="setlink" data-act="again">Try again</button> \u00b7 <button class="setlink" data-act="back">Back</button></div>`,
        {keep: () => { this.set('inputOffsetMs', clamp(m, -250, 250)); back(); }, sight: () => this.calRun('sight', back), again, back: () => back()});
    } else {
      const snd = this.tuned ? this.tuned.sound : null, au = snd == null ? this.get('audioOffsetMs') : clamp(snd - m, -100, 400);
      show(`<h2>Well Watched!</h2><div class="rule"></div><p>By sight your taps came ${when(m, 'flash')}${snd == null ? '' : `, so the sound reaches you ${Math.abs(au) < 8 ? 'with the picture' : `about ${Math.abs(au)} ms ${au > 0 ? 'late' : 'early'}`}`}. Keep it, and the game will allow for both from now on.</p>
        <button class="btn" data-act="keep">Keep It</button><button class="btn alt" data-act="again">Try Again</button>
        <div><button class="setlink" data-act="back">Back</button></div>`,
        {keep: () => { this.set('inputOffsetMs', clamp(m, -250, 250)); this.set('audioOffsetMs', au); back(); }, again, back: () => back()});
    }
  },

  // After each round (W6's endRound): with 16 or more hits, a steady lean of more than 25 ms early or late moves the
  // tap offset half way toward it, so it settles over two or three rounds and never changes mid-song. Returns a line
  // for the round card, or ''.
  autoTune() {
    let note = '';
    const errs = S.stats && S.stats.errs;
    if (errs && errs.length >= 16) {
      const m = this.median(errs);
      if (Math.abs(m) > .025) {
        this.set('inputOffsetMs', Math.round(clamp(this.get('inputOffsetMs') + m * 1000 * .5, -250, 250)));
        note = `Your drum ran a hair ${m > 0 ? 'behind' : 'ahead of'} the fife, so the drummer tuned your sticks.`;
      }
    }
    if (errs) errs.length = 0;
    if (!note && this.wireless() && !store.get('armyoftwo.wirelessHint', false)) { store.set('armyoftwo.wirelessHint', true); note = this.WIRELESS; }
    return note;
  },

  styled: false,
  style() {
    if (this.styled) return; this.styled = true;
    const s = document.createElement('style');
    s.textContent = `
.set{display:grid;grid-template-columns:auto 1fr auto;gap:9px 12px;align-items:center;text-align:left;margin:2px 0 10px}
.set b{font-family:"IM Fell English SC",Georgia,serif;font-weight:400;font-size:18px;color:var(--navy);white-space:nowrap}
.set .v{font-size:14px;font-style:italic;color:var(--ink-soft);min-width:60px;text-align:right;white-space:nowrap}
.set .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.set .pill{font-size:15px;padding:3px 12px 4px}
.set input[type=range]{width:100%;margin:0;accent-color:var(--red-deep)}
.set-help{text-align:left;margin:0 0 12px}
.nudge{font-family:Georgia,serif;font-size:19px;line-height:1;width:40px;height:30px;padding:0;border-radius:15px;border:1.5px solid var(--ink-soft);background:rgba(255,255,255,.35);color:var(--ink);cursor:pointer}
.nudge:active,.setlink:active{transform:translateY(1px)}
.setlink{font-family:"IM Fell English SC",Georgia,serif;font-size:17px;color:var(--navy);background:none;border:none;border-bottom:1px dotted var(--navy);border-radius:0;padding:0 2px;margin:10px 4px 0;cursor:pointer}
.set-short{display:none}
.card:has(>.setlink.corner){position:relative}
.setlink.corner{position:absolute;top:12px;right:16px;margin:0;font-size:16px}
.tune-pad{width:150px;height:150px;margin:10px auto 8px;border-radius:50%;cursor:pointer;touch-action:none;transition:transform .06s;
  background:radial-gradient(circle at 50% 44%,#f8eed4 0 50%,#e0cfa4 51% 57%,#a8322f 58% 66%,#6e1b1c 67% 100%);
  box-shadow:0 0 0 3px #e9c98a inset,0 6px 0 #4a1011,0 10px 22px rgba(0,0,0,.3)}
.tune-pad.hit{transform:scale(.95)}
.tune-pad.flash{box-shadow:0 0 0 3px #e9c98a inset,0 6px 0 #4a1011,0 0 0 9px rgba(217,164,65,.95),0 0 50px 16px rgba(255,214,120,.95)}
.dots{display:flex;gap:6px;justify-content:center;margin:6px 0 14px}
.dots i{width:10px;height:10px;border-radius:50%;border:1.5px solid var(--ink-soft);box-sizing:border-box}
.dots i.on{background:var(--red-deep);border-color:var(--red-deep)}
@media (max-width:640px),(max-height:520px){.set{gap:6px 8px}.set b{font-size:16px}.tune-pad{width:104px;height:104px}}
@media (max-width:520px){.setlink.corner{position:static;display:block;margin:10px auto 0}}
@media (max-height:520px){.set{gap:3px 10px;margin:0 0 6px}.set .pill{font-size:14px;padding:2px 10px 3px}.nudge{height:26px;width:36px;font-size:17px}
  .set-help,.set-rule,.set-long{display:none}.set-short{display:inline}.card .set-sub{margin-bottom:8px}.setlink{margin-top:4px}
  .set-reset{display:inline-block;margin-left:6px}.tune-pad{margin:4px auto}.dots{margin:4px 0 8px}}`;
    document.head.appendChild(s);
  }
};
