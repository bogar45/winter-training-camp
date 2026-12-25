'use strict';
/* The Army of Two: player settings, the settings card, drum tuning and auto-tune. Owner: W4 (controls, timing, audio).
   Contract: aot/contracts.md B.12. Stored as JSON under 'armyoftwo.settings'; only the keys the player has set are
   stored, so the others keep following DEF (reducedMotion follows the system setting until the player changes it).
   inputOffset(): seconds subtracted from input times (+ = the player's taps arrive late).
   audioOffset(): seconds of output latency the device does not report (+ = sounds are scheduled that much earlier).
   The cards use W6's show() and the parchment card of index.html, with a few rules of their own (injected once).
   Tuning the drum (controls-perf C3) runs in S.mode 'calibrate' and hands the mode back when it ends: sixteen stick
   strokes 0.8 s apart, the player taps along, and the median lag of the taps after the first four (anything from a
   quarter second early to over half a second late) is what the player hears plus how late they tap. A silent pass
   with a flashing drum measures the tapping alone; the difference between the two is the sound's own delay (wireless
   headphones). Kept, the two passes set the tap offset and the sound timing; a pass on its own keeps the other half of
   the last tuning where it still fits. autoTune() nudges the tap offset between rounds from real hits. */
const Settings = {
  DEF: {inputOffsetMs: 0, audioOffsetMs: 0, volume: 1, quality: 'auto', storyRate: 1,
    reducedMotion: (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })()},
  KEY: 'armyoftwo.settings',
  WIRELESS: 'Wireless headphones add a small delay, and the game allows for it. For the crispest drumming, play through the speaker.',
  v: null,
  load() { if (!this.v) this.v = Object.assign({}, this.DEF, store.get(this.KEY, {})); return this.v; },
  // a stored value of the wrong type (an old or hand-edited save) reads as the default; keys without a default (such
  // as clock: 'legacy', C2's way back to the old clock) read as stored
  get(k) {
    const v = this.load()[k];
    if (!(k in this.DEF)) return v;
    const d = this.DEF[k];
    return v == null || typeof v !== typeof d ? d : v;
  },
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

  // The settings card; back() returns to the card that opened it (Done, or Escape). Each change redraws the card; a
  // keyboard player keeps the focus on the control they pressed (focus, optional: its data-act).
  open(back, focus) {
    this.style();
    const re = act => this.open(back, act), io = this.get('inputOffsetMs'), ao = this.get('audioOffsetMs'), vol = Math.round(this.get('volume') * 100);
    const rate = this.get('storyRate'), rm = this.get('reducedMotion'), q = this.get('quality');
    const pill = (act, on, label) => `<button class="pill${on ? ' on' : ''}" data-act="${act}">${label}</button>`;
    const nudge = (act, sign, label) => `<button class="nudge" data-act="${act}" aria-label="${label}">${sign}</button>`;
    const acts = {done: () => back(), tune: () => this.calibrate(re)};
    const put = (act, k, v) => { acts[act] = () => { this.set(k, v); re(act); }; };
    put('in_dn', 'inputOffsetMs', clamp(io - 5, -250, 250)); put('in_up', 'inputOffsetMs', clamp(io + 5, -250, 250));
    put('au_dn', 'audioOffsetMs', clamp(ao - 10, -100, 400)); put('au_up', 'audioOffsetMs', clamp(ao + 10, -100, 400));
    put('rate_n', 'storyRate', 1); put('rate_s', 'storyRate', .8); put('rm_0', 'reducedMotion', false); put('rm_1', 'reducedMotion', true);
    put('q_auto', 'quality', 'auto'); put('q_high', 'quality', 'high'); put('q_low', 'quality', 'low');
    acts.reset = () => { store.set(this.KEY, {}); this.v = null; applyVolume(); S.songCtx0 = null; re('reset'); };
    const row = (label, ctl, val) => `<div class="set-i"><b>${label}</b>${ctl}${val || ''}</div>`;
    show(`<h2>Settings</h2><div class="sub set-sub">Set the fife and drum to suit you</div><div class="rule set-rule"></div>
      <div class="set">
        ${row('Volume', `<input type="range" min="0" max="100" step="5" value="${vol}" data-set="volume" aria-label="Volume">`, `<span class="v" data-v="volume">${vol}%</span>`)}
        ${row('Tap timing', `<span class="row">${nudge('in_dn', '\u2212', 'Taps judged later')}${nudge('in_up', '+', 'Taps judged earlier')}</span>`, `<span class="v">${this.ms(io)}</span>`)}
        ${row('Sound timing', `<span class="row">${nudge('au_dn', '\u2212', 'Sound later')}${nudge('au_up', '+', 'Sound earlier')}</span>`, `<span class="v">${this.ms(ao)}</span>`)}
        ${row('Story pace', `<span class="row wide">${pill('rate_n', rate !== .8, 'Normal')}${pill('rate_s', rate === .8, 'Slower')}</span>`)}
        ${row('Motion', `<span class="row wide">${pill('rm_0', !rm, 'Full')}${pill('rm_1', rm, 'Gentle')}</span>`)}
        ${row('Detail', `<span class="row wide">${pill('q_auto', q === 'auto', 'Auto')}${pill('q_high', q === 'high', 'High')}${pill('q_low', q === 'low', 'Low')}</span>`)}
      </div>
      <p class="small set-help">If the game calls your taps late when they felt right, press + by Tap timing; if it calls them early, press \u2212. If the music lags behind the notes (wireless headphones), press + by Sound timing. Or tune your drum, and the drummer sets both for you.</p>
      ${this.wireless() ? `<p class="small">${this.WIRELESS}</p>` : ''}
      <button class="btn" data-act="done" data-esc>Done</button><button class="btn alt" data-act="tune">Tune Your Drum</button>
      <div class="set-reset"><button class="setlink" data-act="reset"><span class="set-long">Put everything back as it was</span><span class="set-short">Put it all back</span></button></div>`,
      acts);
    if (focus && keyNav) { const b = card.querySelector(`[data-act="${focus}"]`); if (b) b.focus(); }
    const r = card.querySelector('[data-set=volume]'), lab = card.querySelector('[data-v=volume]');
    if (r) {
      r.addEventListener('input', () => { this.set('volume', +r.value / 100); if (lab) lab.textContent = r.value + '%'; });
      r.addEventListener('change', () => { initAudio(); if (A) snare(A.currentTime + .02, .3); });   // hear the new level
    }
  },

  // ---- tuning the drum (controls-perf C3) ----
  cal: null,          // the pass in progress: {pass 'sound' | 'sight', back, prev mode, n, gap, taps, c0, p0, shown, bus, ...}
  tuned: null,        // this visit's results in ms, {sound, sight} (null = not tuned): with both, a Keep sets both offsets
  calibrate(back) {
    this.style(); this.calStop(); this.tuned = {sound: null, sight: null};
    show(`<h2>Tune Your Drum</h2><div class="sub set-sub">As a drummer does before muster</div><div class="rule set-rule"></div>
      <p>The drummer will beat sixteen strokes. ${touchUI() ? 'Tap the drum with every stroke you hear.' : 'Tap along with every stroke you hear: press <kbd>J</kbd> or the <kbd>Space</kbd> bar, or click the drum.'} The first few strokes are only for finding the beat.</p>
      <p class="small">Or tune by sight: the drum flashes without a sound and you tap with the flashes. Tune both ways, and the drummer can tell how late the sound reaches you (wireless headphones).</p>
      ${this.wireless() ? `<p class="small">${this.WIRELESS}</p>` : ''}
      <button class="btn" data-act="begin">Begin</button><button class="btn alt" data-act="sight">Tune by Sight</button>
      <div><button class="setlink" data-act="back" data-esc>Back</button></div>`,
      {begin: () => this.calRun('sound', back), sight: () => this.calRun('sight', back), back: () => back()});
  },
  calRun(pass, back) {
    this.calStop();
    if (!this.tuned) this.tuned = {sound: null, sight: null};
    if (pass === 'sound' && !master) {
      show(`<h2>Tune Your Drum</h2><div class="rule set-rule"></div><p>This device gives the game no sound, so the drum cannot be tuned by ear.</p>
        <button class="btn" data-act="sight">Tune by Sight</button><div><button class="setlink" data-act="back" data-esc>Back</button></div>`, {sight: () => this.calRun('sight', back), back: () => back()});
      return;
    }
    if (A && A.state !== 'running') quietly(A.resume());
    if (S.mode === 'play') { stopBand(.02); S.songCtx0 = null; }           // from the pause card: no queued band notes
    const N = 16, gap = .8, lead = 1.2;
    const c = this.cal = {pass, back, prev: S.mode, n: N, gap, taps: [], c0: 0, p0: 0, shown: [], bus: null, timer: 0, hitT: 0, lit: -1, live: true, dots: null};
    S.mode = 'calibrate';
    show(`<h2>${pass === 'sound' ? 'Listen\u2026' : 'Watch the Drum\u2026'}</h2>
      <div class="sub">${pass === 'sound' ? 'Tap with each stroke of the sticks' : 'No sound this time: tap each time the drum flashes'}</div>
      <div class="tune-pad" data-pad></div><div class="dots">${'<i></i>'.repeat(N)}</div>
      <button class="btn alt" data-act="stop">Stop</button>`, {stop: () => { this.calStop(); back(); }});
    const pad = card.querySelector('[data-pad]'), dots = c.dots = card.querySelectorAll('.dots i');
    if (pad) pad.addEventListener('pointerdown', e => { e.preventDefault(); this.calTap(e); });
    c.timer = setTimeout(() => this.calDone(), (lead + N * gap + .6) * 1000);
    if (pass === 'sound') {
      // the strokes; nothing on screen keeps the beat (the dots light only as taps count, calTap), so the ear alone does
      c.bus = A.createGain(); c.bus.connect(master);
      c.c0 = A.currentTime + lead;
      for (let i = 0; i < N; i++) { const at = c.c0 + i * gap; stick(at, c.bus); if (i % 4 === 0) boom(at, .1, 90, .12, c.bus); }
      return;
    }
    // the sight pass: the flashes (each shown for about 145 ms; when it reached the screen is kept) and the dots
    c.p0 = performance.now() + lead * 1000;
    const tick = ts => {
      if (this.cal !== c) return;
      const k = (ts + VIS_LAT - c.p0) / (gap * 1000), i = Math.floor(k);
      if (i !== c.lit) { c.lit = i; for (let j = 0; j < dots.length; j++) dots[j].classList.toggle('on', j <= i); }
      if (pad) {
        const on = i >= 0 && i < N && k - i < .18;
        if (on && c.shown[i] == null) c.shown[i] = ts + VIS_LAT;
        pad.classList.toggle('flash', on);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  },
  // A tap (key or pointer), against the stroke it answers, as heard (sound) or as shown (sight): the stroke from a
  // quarter second after it to a quarter second before the next, so a late sound (wireless headphones) still finds its
  // own stroke. Strokes 1-4 are for finding the beat and do not count.
  calTap(e) {
    const c = this.cal; if (!c) return;
    const pad = card.querySelector('[data-pad]');
    if (pad) { pad.classList.add('hit'); clearTimeout(c.hitT); c.hitT = setTimeout(() => pad.classList.remove('hit'), 90); }
    const ts = eventTime(e);
    if (c.pass === 'sound') {
      if (Sync.off == null) return;
      const heard = ts / 1000 + Sync.off, i = Math.floor((heard - c.c0 + .25) / c.gap);
      if (i < 0 || i >= c.n) return;
      if (c.dots && c.dots[i]) c.dots[i].classList.add('on');
      if (i >= 4) c.taps.push(heard - (c.c0 + i * c.gap));
    } else {
      const i = Math.floor((ts - c.p0 + 250) / (c.gap * 1000)), seen = c.shown[i];
      if (i >= 4 && i < c.n && seen != null) c.taps.push((ts - seen) / 1000);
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
  // What a Keep stores, in ms. The sound pass measures how late the player hears plus how late they tap (m), which the
  // tap offset and the sound timing share; the sight pass measures the tapping alone. With both: io = sight, ao =
  // sound - sight. A sound pass alone keeps the stored sound timing when the rest is a plausible tap offset (-100 to
  // +150 ms); otherwise the device has changed: up to 120 ms is taken as tapping (a speaker, ao 0), more as a 30 ms
  // tap and the rest sound delay. A sight pass alone sets the tap offset and leaves the sound timing as it was.
  split(pass, m) {
    const t = this.tuned || {}, ao0 = this.get('audioOffsetMs');
    if (pass === 'sight') return t.sound != null ? {io: m, ao: clamp(t.sound - m, -100, 400), both: true} : {io: m, ao: ao0};
    if (t.sight != null) return {io: t.sight, ao: clamp(m - t.sight, -100, 400), both: true};
    const r = m - ao0;
    if (r >= -100 && r <= 150) return {io: r, ao: ao0};
    return m <= 120 ? {io: m, ao: 0, moved: true} : {io: 30, ao: clamp(m - 30, -100, 400), moved: true};
  },
  calDone() {
    const c = this.calStop(); if (!c) return;
    const back = c.back, again = () => this.calRun(c.pass, back), errs = c.taps;
    if (errs.length < 6) {
      show(`<h2>Tune Your Drum</h2><div class="rule set-rule"></div><p>${c.pass === 'sound'
        ? 'The drummer could not hear enough taps to tune by. Try again, and tap with every stroke you hear. If the sound reaches you very late (wireless headphones), tune by sight instead.'
        : 'The drummer could not see enough taps to tune by. Try again, and tap each time the drum flashes.'}</p>
        <button class="btn" data-act="again">Try Again</button>${c.pass === 'sound' ? '<button class="btn alt" data-act="sight">Tune by Sight</button>' : ''}
        <div><button class="setlink" data-act="back" data-esc>Back</button></div>`, {again, sight: () => this.calRun('sight', back), back: () => back()});
      return;
    }
    const m = Math.round(this.median(errs) * 1000), when = (x, what) => Math.abs(x) < 8 ? `right with the ${what}` : `${Math.abs(x)} ms ${x > 0 ? 'after' : 'before'} the ${what}`;
    const late = au => Math.abs(au) < 8 ? 'with the picture' : `about ${Math.abs(au)} ms ${au > 0 ? 'late' : 'early'}`;
    this.tuned[c.pass] = m;
    const k = this.split(c.pass, m), keep = () => { this.set('inputOffsetMs', clamp(k.io, -250, 250)); this.set('audioOffsetMs', k.ao); back(); };
    if (c.pass === 'sound') {
      const more = k.both ? `<p class="small">With your sight tuning, the sound reaches you ${late(k.ao)}.</p>`
        : k.moved ? `<p class="small">${k.ao > this.get('audioOffsetMs') ? 'That is more than a tap\'s own delay: the sound must be reaching you late (wireless headphones?)' : 'That is far from your last tuning (a speaker now, not headphones?)'}, so the drummer will set the Sound timing to ${this.ms(k.ao)} as well. Tune by sight too, to be sure.</p>`
        : '<p class="small">You can also tune by sight: the drum flashes without a sound, and the difference shows how late the sound reaches you (wireless headphones).</p>';
      show(`<h2>Well Struck!</h2><div class="rule set-rule"></div><p>Your taps came ${when(m, 'sticks')}. Keep it, and the game will allow for that from now on.</p>${more}
        <button class="btn" data-act="keep">Keep It</button>${k.both ? '' : '<button class="btn alt" data-act="sight">Tune by Sight Too</button>'}
        <div><button class="setlink" data-act="again">Try again</button> \u00b7 <button class="setlink" data-act="back" data-esc>Back</button></div>`,
        {keep, sight: () => this.calRun('sight', back), again, back: () => back()});
    } else {
      show(`<h2>Well Watched!</h2><div class="rule set-rule"></div><p>By sight your taps came ${when(m, 'flash')}${k.both ? `, so the sound reaches you ${late(k.ao)}. Keep it, and the game will allow for both from now on.` : '. Keep it, and the game will allow for that from now on.'}</p>
        ${k.both ? '' : '<p class="small">Tune by ear too, and the drummer can also tell how late the sound reaches you.</p>'}
        <button class="btn" data-act="keep">Keep It</button>${k.both ? '' : '<button class="btn alt" data-act="ear">Tune by Ear Too</button>'}
        <div><button class="setlink" data-act="again">Try again</button> \u00b7 <button class="setlink" data-act="back" data-esc>Back</button></div>`,
        {keep, ear: () => this.calRun('sound', back), again, back: () => back()});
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
.set-i{display:contents}.set .wide{grid-column:span 2}
.set b{font-family:"IM Fell English SC",Georgia,serif;font-weight:400;font-size:18px;color:var(--navy);white-space:nowrap}
.set .v{font-size:14px;font-style:italic;color:var(--ink-soft);min-width:60px;text-align:right;white-space:nowrap}
.set .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.set .pill{font-size:15px;padding:3px 12px 4px}
.set input[type=range]{width:100%;margin:0;accent-color:var(--red-deep)}
.set-help{text-align:left;margin:0 0 12px}
.nudge{font-family:Georgia,serif;font-size:19px;line-height:1;width:40px;height:30px;padding:0;border-radius:15px;border:1.5px solid var(--ink-soft);background:rgba(255,255,255,.35);color:var(--ink);cursor:pointer}
.nudge:active,.setlink:active{transform:translateY(1px)}
.setlink:focus-visible,.nudge:focus-visible{outline:3px solid #e9b949;outline-offset:3px}
.setlink:focus:not(:focus-visible),.nudge:focus:not(:focus-visible){outline:none}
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
  .set-reset{display:inline-block;margin-left:6px}.tune-pad{margin:4px auto}.dots{margin:4px 0 8px}}
@media (max-height:520px) and (min-width:600px){.card:has(.set){max-width:860px}
  .set{grid-template-columns:auto minmax(110px,1fr) auto auto auto;gap:4px 8px}.set .wide{grid-column:auto}.set .v{min-width:44px}
  .set-i:nth-child(n+4) b{padding-left:18px}.set-i:nth-child(1)>*{order:1}.set-i:nth-child(4)>*{order:2}.set-i:nth-child(2)>*{order:3}
  .set-i:nth-child(5)>*{order:4}.set-i:nth-child(3)>*{order:5}.set-i:nth-child(6)>*{order:6}}
@media (pointer:coarse){.set .pill{min-height:36px;padding:6px 12px}.nudge{width:46px;height:38px}.set input[type=range]{height:34px}
  .setlink{padding:10px 8px;margin-top:2px;border-bottom:none;text-decoration:underline dotted;text-underline-offset:4px}
  .setlink.corner{top:1px;right:4px;padding:13px 12px;min-width:44px;min-height:44px}}`;
    document.head.appendChild(s);
  }
};
