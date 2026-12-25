'use strict';
/* The Army of Two: the cards (title, round, round complete, victory, defeat, "What Really Happened?", pause) and the
   Story wiring. Owner: W6 (story, text and screens). See aot/contracts.md:
   - B.9, the wiring: title -> prologue -> round 1; after round r's card, interlude r + 1; the epilogue before the
     victory card, the defeat scene before the defeat card; roundIntro(r) sets S.mixTarget. A hidden page pauses play
     (below); during a scene the director suspends and resumes the AudioContext itself (story.js). The director also
     writes the prologue's "seen" flag (armyoftwo.seenPrologue) when the prologue plays to its end; the title reads it.
   - B.10, input: cards are DOM buttons in #overlay; a button is blurred after its click (K1); Enter or Space presses
     the card's first .btn (input.js), or the button that has the keyboard focus (here). This file's cards ignore
     presses for a moment after they appear, so keys mashed in play or in a scene never dismiss a card unseen. Arrows,
     Page Up/Down, Home and End scroll a card's text; on the "What Really Happened?" card Space and Enter turn the page
     first, and Enter presses Back only at the end.
   - B.12, the settings button; B.13, the words: every narrative string comes from STORY.text (story-data.js); the
     pause card, the how-to, the stat labels and the gazette's small words are this file's own, and so is the title's
     "Straight to Round 1" link until STORY.text.title.skip holds it.
   The layout lives in index.html's CSS (R10: it never depends on which serif face loads). Screens.fit() places each
   card in the game rectangle: below the HUD panels and above the music strip when it fits there (B.8: view, Layout,
   safeInsets() and touchUI() are view.js's). */
const overlay = document.getElementById('overlay'), card = document.getElementById('card');

// This file's helpers (contracts.md F.5: members, not new top-level names).
const Screens = {
  GUARD_MS: 450,         // this file's cards ignore presses this long after they appear (the fade-in takes .35 s)
  GUARD_PLAY_MS: 700,    // the round-complete card follows live play, where Space is the Grand Huzzah key
  MIN_TALL: 360,         // CSS px: a card that cannot fit between the HUD and the strip covers the strip, not the HUD,
                         // when that leaves it at least this tall
  MIN_TITLE: 220,        // CSS px: the title keeps the strip free for the warm-up when that leaves it this tall
  LINE: 48,              // CSS px scrolled by an arrow key
  DOCK_X: 468,           // world px: the docked title's right edge, short of the warship's jib boom (x 480)
  DOCK_MIN: 400,         // CSS px: the docked title's width, at least (narrower, it stays a wide card over the scene)
  DOCK_MAX: 520,         // and at most (a big screen: a broadside, not a wall of text)
  shownAt: 0, guard: 0, fitTimer: 0,
  SEEN_KEY: 'armyoftwo.seenPrologue',
  NUM: ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'],

  // A STORY.text template with {name} placeholders filled from o (placeholders without a value stay as they are).
  fill: (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => (k in o ? o[k] : m)),
  // Small counts in words, for young readers ("Three barges reached the shore"); cap capitalizes a sentence's start.
  word(n, cap) { const w = Screens.NUM[n] || n.toLocaleString(); return cap ? w[0].toUpperCase() + w.slice(1) : w; },
  saved: () => S.schooners.filter(s => !s.burnt).length,
  newGame() { resetGame(); roundIntro(0); },               // Play Again, Try Again: replays skip the prologue (narrative 1.5)
  diffName: () => (DIFFS[S.diff] || DIFFS.recruit).name,
  // A count the game made, in the lining figures of the end cards' numbers (index.html .num); dates such as 1814 stay
  // in IM Fell's own figures.
  fig: s => `<span class="num">${s}</span>`,
  bestLine: () => S.best ? `Best score as ${Screens.diffName()}: ${Screens.fig(S.best.toLocaleString())}` : '',
  quiet(p) { if (p && p.catch) p.catch(() => {}); },        // suspend() and resume() may reject; never log
  reduced: () => !!Settings.get('reducedMotion'),

  // The game rectangle in CSS px (contracts.md B.8: device px = (screen * s) * dpr + (ox, oy)).
  rect() {
    const d = view.dpr || 1, s = view.s > 0 ? view.s : Math.min(innerWidth / W, innerHeight / H);
    return {x: view.ox / d, y: view.oy / d, s};
  },
  // Places the card. Its box spans the window (less the safe areas) left to right. Top to bottom it takes the first of
  // these that holds the card's natural height: between the HUD panels (drawn in play and between) and the music strip,
  // centered; from the HUD down to the game's foot, at the top (an iPad's letterbox bands stay clear); the whole window,
  // centered. A card taller than all of them scrolls inside its box: the second box when that is tall enough
  // (MIN_TALL), else the whole window (phones). The title card keeps the strip free for the warm-up when there is room
  // (MIN_TITLE), and sits at the top of its box so the beach shows below it; where a phone's letterbox bars hold the
  // fife and drum pads (view.js, Layout.pads), it stays between them too, so the pads play the warm-up as well.
  fit() {
    if (overlay.classList.contains('hide')) return;
    const g = Screens.rect(), I = safeInsets(), vh = innerHeight, os = overlay.style;
    const wTop = Math.max(10, I.t + 6), wFoot = Math.max(wTop + 1, vh - Math.max(10, I.b + 6));          // the window
    const t0 = Math.max(wTop, g.y + 6), b0 = Math.max(t0 + 1, Math.min(wFoot, g.y + H * g.s - 6));       // the game
    const hud = S.mode === 'play' || S.mode === 'between';
    const hudFoot = Math.max(Layout.left.y + Layout.left.h, Layout.right.y + Layout.right.h) + 6;
    const top = Math.min(b0 - 1, Math.max(t0, g.y + (hud ? hudFoot : 10) * g.s));
    const strip = Math.max(top + 1, Math.min(b0, g.y + HW_Y * g.s - 8));
    const title = card.classList.contains('k-title'), pads = title && Layout.pads;
    const ol = Math.max(12, I.l + 6, pads ? g.x : 0);
    let or = Math.max(12, I.r + 6, pads ? innerWidth - g.x - W * g.s : 0);
    // the card's natural height: measured with no height limit, in the width its box gives it
    const measure = () => { card.style.maxHeight = 'none'; const n = card.offsetHeight; card.style.maxHeight = ''; return n; };
    os.setProperty('--ol', ol + 'px');
    os.setProperty('--ot', wTop + 'px'); os.setProperty('--ob', (vh - wFoot) + 'px');
    // The title docks at the left when it fits there whole, a narrow broadside that ends before the warship (world x
    // DOCK_X), so the painting shows: the ship, the barges, the sisters and the light (index.html .dock).
    let dock = false;
    card.classList.remove('dock');
    if (title && !pads) {
      const w = Math.min(Screens.DOCK_MAX, g.x + Screens.DOCK_X * g.s - ol);
      if (w >= Screens.DOCK_MIN && strip - top >= Screens.MIN_TITLE) {
        card.classList.add('dock'); os.setProperty('--or', (innerWidth - ol - w) + 'px');
        if (measure() <= strip - top) { dock = true; or = innerWidth - ol - w; } else card.classList.remove('dock');
      }
    }
    overlay.classList.toggle('dock', dock);
    os.setProperty('--or', or + 'px');
    const need = measure();
    let box, atTop = true;
    if (need <= strip - top || (title && strip - top >= Screens.MIN_TITLE)) { box = [top, strip]; atTop = title; }
    else if (need <= b0 - top || b0 - top >= Screens.MIN_TALL) box = [top, b0];
    else { box = [wTop, wFoot]; atTop = false; }
    overlay.classList.toggle('at-top', atTop);
    os.setProperty('--ot', box[0] + 'px'); os.setProperty('--ob', (vh - box[1]) + 'px');
    Screens.more();
  },
  // The view is resized by main.js's own listener, after this file's (it may wait up to a quarter second for a frame):
  // fit at once, and again once the view has surely changed (a turned phone may report its new size late).
  refit() { setTimeout(Screens.reflow, 0); clearTimeout(Screens.fitTimer); Screens.fitTimer = setTimeout(Screens.reflow, 400); },
  // The element that scrolls the card's text: .bd, or the gazette's column in the wide victory and defeat spread.
  scroller() {
    for (const el of card.querySelectorAll('.bd, .rp')) {
      const o = getComputedStyle(el).overflowY;
      if ((o === 'auto' || o === 'scroll') && el.clientHeight > 0) return el;
    }
    return null;
  },
  // While there is more text below, the scroller fades at its foot and a small chevron shows; when it has scrolled,
  // it fades at its head too.
  more() {
    const sc = Screens.scroller(), chip = card.querySelector('.morechip');
    for (const el of card.querySelectorAll('.sc')) if (el !== sc) el.classList.remove('sc');
    const more = !!sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight > 4;
    if (sc) sc.classList.add('sc');
    card.classList.toggle('more', more);
    card.classList.toggle('top', !!sc && sc.scrollTop > 2);
    if (!chip) return;
    if (more) {
      const r = sc.getBoundingClientRect(), c = card.getBoundingClientRect();
      chip.style.left = Math.round(r.left - c.left + r.width / 2) + 'px';
      chip.style.top = Math.round(r.bottom - c.top - 28) + 'px';
    }
    chip.classList.toggle('on', more);
  },
  // Quit asks first: one stray tap must not throw a game away. Keep Playing (the first button) is what Enter and Space
  // press.
  quit() {
    show(`<div class="bd"><h2>Leave this game?</h2><div class="sub">Your score for this game will be lost.</div></div>
      <div class="ft"><button class="btn big" data-act="go" data-esc>Keep Playing</button><button class="btn ghost" data-act="home">Quit</button></div>`,
      {go: togglePause, home: () => { S.paused = false; Screens.resumeAudio(); titleScreen(); }}, 'pause');
  },
  // Pausing silences the music without a click: audio.js's audioPause fades the master out and then suspends the
  // context, and audioResume resumes it at the set volume (contracts.md note 11). With an audio.js that has neither,
  // the context is suspended and resumed directly, as before.
  pauseAudio() { if (typeof audioPause === 'function') audioPause(); else if (A) Screens.quiet(A.suspend()); },
  resumeAudio() { if (typeof audioResume === 'function') audioResume(); else if (A) { Screens.quiet(A.resume()); applyVolume(); } },
  // Settings from the pause card. The sound is back on while Settings is open (the band stays stopped), so a new
  // volume is heard and the drum can be tuned by ear; its Done (or Escape) brings back the pause card, which silences
  // it again.
  pauseSettings() { Screens.resumeAudio(); Settings.open(showPause); },
  page(dy) { const sc = Screens.scroller(); if (sc) sc.scrollBy({top: dy, behavior: Screens.reduced() ? 'auto' : 'smooth'}); },
  atEnd(sc) { return sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2; },

  // The difficulty pills change in place, so the card keeps its scroll position on a small screen.
  setDiff(k) {
    S.diff = k; store.set('armyoftwo.diff', k); S.best = store.get(bestKey(), 0);
    card.querySelectorAll('.pill').forEach(b => { const on = b.dataset.act === 'd_' + k; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const bl = card.querySelector('.best'); if (bl) bl.innerHTML = Screens.bestLine();
  },

  // The rotate prompt (index.html #rotate). A touch screen held upright (taller than 1.15 times its width) shrinks the
  // game to a thin band, so a small card asks the player to turn it sideways, over the title and every card. A round in
  // play pauses first, and its pause card waits under the prompt. A playing scene cannot pause, so the prompt waits for
  // the scene's next card (show() checks again). Turning the screen sideways hides it; "Play anyway" hides it for the
  // rest of the visit (sessionStorage, so a new visit asks again). While it shows, the card under it is inert, and
  // keys never reach the game or the card: Enter, Space and Escape mean "Play anyway".
  ROT_KEY: 'armyoftwo.rotateOk',
  ROT_PHONE: 'Turn your phone sideways to play',
  ROT_TABLET: 'Turn your tablet sideways to play',
  rotOn: false, rotMem: false,
  rotOk() { if (Screens.rotMem) return true; try { return !!sessionStorage.getItem(Screens.ROT_KEY); } catch (e) { return false; } },
  rotWant: () => touchUI() && innerHeight > innerWidth * 1.15 && !Screens.rotOk(),
  rotCheck() {
    const want = Screens.rotWant();
    if (want && !Screens.rotOn) {
      if (S.mode === 'story' && Story.active) return;
      Screens.rotShow(true);
    } else if (!want && Screens.rotOn) Screens.rotShow(false);
    if (want && S.mode === 'play' && !S.paused) togglePause();
  },
  rotShow(on) {
    const el = document.getElementById('rotate'); if (!el) return;
    Screens.rotOn = on;
    el.classList.toggle('hide', !on); el.setAttribute('aria-hidden', on ? 'false' : 'true');
    overlay.inert = on;
    if (on) {
      const h = el.querySelector('h2'); if (h) h.textContent = innerWidth >= 600 ? Screens.ROT_TABLET : Screens.ROT_PHONE;
      document.documentElement.classList.toggle('rm', Screens.reduced());
      const b = el.querySelector('button'); if (b) b.focus({preventScroll: true});
      return;
    }
    const a = document.activeElement; if (a && el.contains(a)) a.blur();
    const h = !overlay.classList.contains('hide') && card.querySelector('#card-h'); if (h) h.focus({preventScroll: true});
  },
  rotDismiss() {
    Screens.rotMem = true;
    try { sessionStorage.setItem(Screens.ROT_KEY, '1'); } catch (e) {}
    Screens.rotShow(false);
  },
  // A resize or a turn of the device: the prompt first (it may pause play and open the pause card), then the card.
  reflow() { Screens.rotCheck(); Screens.fit(); },
};

// Shows a card. actions maps each data-act to its function (called with no arguments). kind (optional, this file's
// cards): 'title' | 'round' | 'done' | 'end' | 'truth' | 'pause', which lays the card out as a scrolling body (.bd)
// above a row of buttons (.ft) and guards it against presses in its first moment; a second word adds a variant
// ('round wide'). focus (optional): a selector for the element that takes the keyboard focus; by default the card's
// heading takes it (tabindex -1: screen readers announce the card, and Enter and Space still press the first .btn).
function show(html, actions, kind, focus) {
  const k = kind ? kind.split(' ')[0] : '';
  overlay.className = k ? 'k-' + k : '';
  document.documentElement.classList.toggle('rm', Screens.reduced());
  card.className = kind ? 'card k ' + kind.split(' ').map(w => 'k-' + w).join(' ') : 'card';
  card.innerHTML = html + (kind ? '<div class="morechip" aria-hidden="true"></div>' : '');
  card.scrollTop = 0;
  Screens.shownAt = performance.now();
  Screens.guard = !kind ? 0 : k === 'done' ? Screens.GUARD_PLAY_MS : Screens.GUARD_MS;
  const h = card.querySelector('h1, h2');
  if (h) { h.id = 'card-h'; h.tabIndex = -1; card.setAttribute('aria-labelledby', 'card-h'); } else card.removeAttribute('aria-labelledby');
  card.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', e => {
    // K1: a focused button must never take a later Space or Enter. A difficulty pill pressed from the keyboard (Enter
    // or Space: a click with no pointer, detail 0) keeps the focus, so Tab goes on to the next control; pressed with a
    // mouse or a finger it lets go, so Enter still sounds the alarm.
    if (!(e.detail === 0 && b.classList.contains('pill'))) b.blur();
    if (overlay.classList.contains('hide')) return;       // a second click while the card fades out does nothing
    if (performance.now() - Screens.shownAt < Screens.guard) return;   // a press left over from play or a scene
    if (!S.paused) initAudio();                           // a paused round's cards keep the music silent (Resume wakes it)
    const f = actions && actions[b.dataset.act]; if (f) f();
  }));
  const chip = card.querySelector('.morechip');
  if (chip) chip.addEventListener('click', () => { const sc = Screens.scroller(); if (sc) Screens.page(sc.clientHeight * .85); });
  Screens.fit();
  const f = (focus && card.querySelector(focus)) || h;
  if (f) f.focus({preventScroll: true});
  Screens.rotCheck();                                     // an upright phone: the rotate prompt goes over the card
}
function hide() {
  overlay.classList.add('hide');
  const a = document.activeElement; if (a && a !== document.body && card.contains(a)) a.blur();
}
// The button that has the keyboard focus (Tab) answers Enter and Space itself; with no button focused, input.js presses
// the card's first .btn. Repeats never press twice.
card.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  if (e.target !== card && e.target.closest('button, [data-act]')) { e.stopPropagation(); if (e.repeat) e.preventDefault(); }
});
// Keys that scroll a card's text. They run before input.js's (document before window), so Space and Enter on the
// "What Really Happened?" card turn the page instead of pressing Back; at the end Enter goes on to input.js (Back).
document.addEventListener('keydown', e => {
  if (overlay.classList.contains('hide') || e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'INPUT') return;
  if (S.mode === 'calibrate' || (S.mode === 'story' && Story.active)) return;   // those keys are input.js's
  const sc = Screens.scroller(); if (!sc) return;
  const truth = card.classList.contains('k-truth'), pg = Math.max(Screens.LINE, sc.clientHeight * .85);
  let dy = null;
  switch (e.code) {
    case 'ArrowDown': dy = Screens.LINE; break;
    case 'ArrowUp': dy = -Screens.LINE; break;
    case 'PageDown': dy = pg; break;
    case 'PageUp': dy = -pg; break;
    case 'Home': dy = -sc.scrollHeight; break;
    case 'End': dy = sc.scrollHeight; break;
    case 'Space': if (truth) dy = e.shiftKey ? -pg : pg; break;
    case 'Enter': if (truth && !Screens.atEnd(sc)) dy = pg; break;
  }
  if (dy === null) return;
  e.preventDefault(); e.stopPropagation();
  if (dy) Screens.page(dy);
});
card.addEventListener('scroll', () => Screens.more(), {capture: true, passive: true});   // scroll events do not bubble
addEventListener('resize', Screens.refit); addEventListener('orientationchange', Screens.refit);
// The rotate prompt's own button, and its keys: while it shows, no key reaches the game or the card under it (this
// runs in the capture phase, before input.js and the listeners above); Tab still moves the focus.
{ const b = document.getElementById('rotate-ok'); if (b) b.addEventListener('click', () => Screens.rotDismiss()); }
document.addEventListener('keydown', e => {
  if (!Screens.rotOn || e.key === 'Tab') return;
  e.stopPropagation();
  if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { e.preventDefault(); if (!e.repeat) Screens.rotDismiss(); }
}, true);

function howTo() {
  return touchUI()
    ? `<div class="how"><b>Fife</b><span>Tap the top music row when a gold note reaches the circle.</span><b>Drum</b><span>Tap the bottom row when a red drum note arrives.</span><b>Run</b><span>Tap a dune on the beach to dash there with your sister.</span><b>Huzzah!</b><span>When the militia meter turns gold, tap it for a Grand Huzzah that frightens every barge.</span></div>`
    : `<div class="how"><b>Fife</b><span><kbd>F</kbd> when a gold note reaches the circle.</span><b>Drum</b><span><kbd>J</kbd> when a red drum note arrives.</span><b>Run</b><span><kbd>←</kbd> <kbd>→</kbd> or <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> to dash between the dunes (or click a dune).</span><b>Huzzah!</b><span>When the militia meter turns gold, press <kbd>Space</kbd> for a Grand Huzzah that frightens every barge.</span><b>Pause</b><span><kbd>P</kbd> or <kbd>Esc</kbd></span></div>`;
}
const bestKey = () => 'armyoftwo.best.' + S.diff;
function saveBest() { S.best = store.get(bestKey(), 0); if (S.score > S.best) { S.best = S.score; store.set(bestKey(), S.best); return true; } return false; }

// The title state (contracts.md B.1): coming back from a game (any mode but 'title') starts a fresh one with the
// camera at rest; always the afternoon palette and no mist. The card: the masthead with the source line and the
// "What really happened?" link, the story in two columns, the warm-up line, then the difficulty and the button. On a
// screen with room, fit() docks it at the left as one narrow column, beside the warship and the barges.
function titleScreen() {
  if (!DIFFS[S.diff]) S.diff = 'recruit';                 // a stored value from another version
  if (S.mode !== 'title') { resetGame(); S.cam = {x: W / 2, y: HW_Y / 2, z: 1}; S.focus = null; }
  S.mode = 'title'; S.mix = 0; S.fog = 0; S.best = store.get(bestKey(), 0);
  // two barges rowing in from the warship, both to the right of a docked card (fit): one just below the ship, one nearer
  S.boats = [{lane: 1, p: .4, fear: .2, st: 'demo', t: 0, shiver: 0, ph: 1, alpha: 1}, {lane: 2, p: .6, fear: .5, st: 'demo', t: 0, shiver: 0, ph: 2, alpha: 1}];
  const T = STORY.text.title, seen = !!store.get(Screens.SEEN_KEY, false), touch = touchUI();
  show(`<div class="bd">
      <div class="mast"><h1>${T.h1}</h1><div class="sub">${T.sub}</div><div class="rule"></div>
        <p class="credit">${T.credit} <button class="link" data-act="truth">${T.truthLink}</button></p></div>
      <div class="cols even">
        <div class="col"><p class="lede">${T.paras[0]}</p></div>
        <div class="col">${T.paras.slice(1).map(p => `<p>${p}</p>`).join('')}</div>
      </div>
      <p class="warm">Warm up first: ${touch ? 'tap the music rows below' : 'press <kbd>F</kbd> and <kbd>J</kbd>'} to play the tune.<span class="best">${Screens.bestLine()}</span></p>
    </div>
    <div class="ft">
      <div class="diff" role="group" aria-label="Difficulty">${Object.entries(DIFFS).map(([k, d]) => `<button class="pill${S.diff === k ? ' on' : ''}" data-act="d_${k}" aria-pressed="${S.diff === k}">${d.name}<small>${d.blurb}</small></button>`).join('')}</div>
      <button class="btn big" data-act="go">${T.button}</button>
      ${seen ? `<button class="link" data-act="skip">${T.skip || 'Straight to Round 1'}</button>` : ''}
      ${Settings.titleButton()}
    </div>`,
    {go: () => { resetGame(); Story.play('prologue', () => roundIntro(0)); },
     skip: Screens.newGame,
     truth: () => truthCard(titleScreen, false),
     settings: () => Settings.open(titleScreen),
     d_recruit: () => Screens.setDiff('recruit'), d_veteran: () => Screens.setDiff('veteran')}, 'title');
}

function roundIntro(r) {
  S.mode = 'between'; S.round = r; S.e8 = 60 / ROUNDS[r].bpm / 2; S.mixTarget = r;   // R5: blend toward r behind the card
  if (r === 0) S.boats = [];
  const R = STORY.text.rounds[r], RC = STORY.text.roundCard, first = r === 0, last = r === ROUNDS.length - 1;
  const pips = ROUNDS.map((x, i) => `<i class="${i <= r ? 'on' : ''}"></i>`).join('');
  const [lead, tail] = RC.fact.split('{fact}');            // 'Did you know? {fact}': the lead words in small capitals
  // the count is of barges: round 3's last boat is the great launch, which its tip names on its own
  const words = `<div class="words"><p class="tipline">${Screens.fill(RC.count, {n: Screens.word(totalBoats(r) - (last ? 1 : 0), true)})} ${R.tip}</p>
      <p class="fact"><b>${lead.trim()}</b> ${R.fact}${tail || ''}</p>
      <p class="gnote">${R.note}</p></div>`;
  show(`<div class="bd">
      <div class="kick">${Screens.fill(RC.kicker, {r: r + 1})}<span class="pips" aria-hidden="true">${pips}</span></div>
      <h2>${R.name}</h2><div class="sub">${R.sub}</div>
      <div class="rule"></div>
      ${first ? `<div class="cols"><div class="col">${words}</div><div class="col">${howTo()}</div></div>` : words}
    </div>
    <div class="ft"><button class="btn big" data-act="go">${RC.button}</button></div>`,
    {go: () => { hide(); startRound(r); }}, first ? 'round wide' : 'round');
}
function endRound() {
  S.notes = []; S.ni = 0;
  const saved = Screens.saved();
  if (saved === 0) { Story.play('defeat', defeat); return; }
  const bonus = saved * 1500;
  S.score += bonus;
  S.mode = 'between';
  const st = S.stats, last = S.round === ROUNDS.length - 1, tune = Settings.autoTune();
  if (last) { Story.play('epilogue', victory); return; }      // above the fanfare: the epilogue's own music leads
  if (A) fanfare(A.currentTime + .1, [67, 71, 74, 79]);
  const RC = STORY.text.roundComplete, r = S.round;
  show(`<div class="bd">
      <div class="kick">${Screens.fill(RC.kicker, {r: r + 1})}</div>
      <h2>${RC.h2}</h2>
      <div class="rule"></div>
      <div class="stats">
        <div class="stat"><div class="n">${st.repelled}</div><div class="l">barges turned back</div></div>
        <div class="stat"><div class="n">${saved}/${S.schooners.length}</div><div class="l">harbor ships saved (+${Screens.fig(bonus.toLocaleString())})</div></div>
        <div class="stat"><div class="n">${S.maxCombo}</div><div class="l">longest streak</div></div>
        <div class="stat"><div class="n">${S.score.toLocaleString()}</div><div class="l">score</div></div>
      </div>${tune ? `<p class="small">${tune}</p>` : ''}
    </div>
    <div class="ft"><button class="btn big" data-act="go">${RC.button}</button></div>`,
    {go: () => { hide(); Story.play('interlude' + (r + 1), () => roundIntro(r + 1)); }}, 'done');
}

// The Phantom Gazette (narrative 3.5): a front page made up from the game, and plainly marked as imagined.
function gazette(won) {
  const G = STORY.text.gazette, st = S.stats, saved = Screens.saved(), lost = S.schooners.length - saved, word = Screens.word;
  const yards = Math.max(5, Math.round((1 - st.closest) * 400)), barges = n => n === 1 ? 'barge' : 'barges';
  const head = !won ? G.heads.lost : saved === S.schooners.length && st.miss === 0 && st.perfect + st.good > 0 ? G.heads.perfect : saved === S.schooners.length ? G.heads.allSaved : st.boss ? G.heads.boss : G.heads.won;
  const L = [Screens.fill(G.lines.men, {men: Screens.fig(Math.max(st.maxMen, 10).toLocaleString())})];
  if (st.closest > .6) L.push(Screens.fill(G.lines.close, {yards: Screens.fig(yards)}));
  if (st.panic) L.push(Screens.fill(G.lines.panic, {n: word(st.panic, true), barges: barges(st.panic)}));
  if (st.huzzahs) L.push(Screens.fill(G.lines.huzzah, {cheers: st.huzzahs === 1 ? 'a thunderous cheer' : word(st.huzzahs) + ' thunderous cheers'}));
  if (st.boss) L.push(G.lines.boss);
  if (st.landed) L.push(Screens.fill(G.lines.landed, {n: word(st.landed, true), barges: barges(st.landed), lost: word(lost), were: lost === 1 ? 'was' : 'were'}));
  L.push(won ? G.lines.wonEnd : G.lines.lostEnd);
  const date = Screens.fill(G.dateline, {edition: Screens.diffName()}).split(' · ').map(s => `<span>${s}</span>`).join('');
  return `<div class="gz"><p class="gkick">${G.kicker}</p><div class="mast">${G.mast}</div><div class="date">${date}</div>
    <div class="head">${head}</div><p class="body">${L.join(' ')}</p><p class="foot">${G.foot}</p></div>`;
}
// The victory and defeat cards are a two-page spread on a big screen: the heading, the numbers and the buttons on the
// left page, the gazette on the right (index.html); on a phone the pages sit side by side above the buttons. After
// the "What Really Happened?" card, Back returns here with the replay button focused, so Enter goes on to a new game.
function victory() {
  S.mode = 'between';   // called as the epilogue's onDone: never leave the game in 'story' (contracts.md B.9)
  S.mixTarget = 3;      // the epilogue ends at night: keep the night sky behind the card (S.round would ease it to dusk)
  const V = STORY.text.victory, rec = saveBest(), st = S.stats, saved = Screens.saved();
  const hits = st.perfect + st.good, acc = Math.round(100 * hits / Math.max(1, hits + st.miss));
  const html = `<div class="bd">
      <div class="lp">
        <h1>${V.h1}</h1><div class="sub">${V.sub}</div>
        <div class="rule"></div>
        <div class="stats grid">
          <div class="stat"><div class="n">${S.score.toLocaleString()}</div><div class="l">${rec ? 'new best score!' : 'final score'}</div></div>
          <div class="stat"><div class="n">${st.repelled}</div><div class="l">boats turned back</div></div>
          <div class="stat"><div class="n">${saved}/${S.schooners.length}</div><div class="l">harbor ships saved</div></div>
          <div class="stat"><div class="n">${acc}%</div><div class="l">notes in time</div></div>
        </div>
        <p class="teaser">${V.teaser}</p>
      </div>
      <div class="rp">${gazette(true)}</div>
    </div>
    <div class="ft"><button class="btn" data-act="truth">${V.buttons.truth}</button><button class="btn alt" data-act="again">${V.buttons.again}</button><button class="btn ghost" data-act="home">${V.buttons.home}</button></div>`;
  const acts = {truth: () => truthCard(back), again: Screens.newGame, home: titleScreen};
  const back = () => show(html, acts, 'end', '[data-act="again"]');
  show(html, acts, 'end');
}
function defeat() {
  S.mode = 'between';
  const D = STORY.text.defeat, rec = saveBest();
  const html = `<div class="bd">
      <div class="lp">
        <h2>${D.h2}</h2><div class="sub">${D.sub}</div>
        <div class="rule"></div>
        <div class="stats">
          <div class="stat"><div class="n">${S.score.toLocaleString()}</div><div class="l">${rec ? 'new best score!' : 'score'}</div></div>
          <div class="stat"><div class="n">${S.stats.repelled}</div><div class="l">boats turned back</div></div>
          <div class="stat"><div class="n">${S.round + 1}</div><div class="l">round reached</div></div>
        </div>
        <p class="real">${D.real}</p>
        <p class="tip">${D.tip}</p>
      </div>
      <div class="rp">${gazette(false)}</div>
    </div>
    <div class="ft"><button class="btn" data-act="again">${D.buttons.again}</button><button class="btn alt" data-act="truth">${D.buttons.truth}</button><button class="btn ghost" data-act="home">${D.buttons.home}</button></div>`;
  const acts = {again: Screens.newGame, truth: () => truthCard(back), home: titleScreen};
  const back = () => show(html, acts, 'end', '[data-act="again"]');
  show(html, acts, 'end');
}
// "What Really Happened?" (narrative 3.8): the record, the story and the game, then the sources. The heading scrolls
// with the text, so a phone has room to read. back() returns to the card it came from; again (default true) offers
// Play Again (not from the title, where no game has been played and Play Again would skip the prologue).
function truthCard(back, again = true) {
  const T = STORY.text.truth;
  show(`<div class="bd truth" tabindex="0">
      <div class="hd"><h2>${T.title}</h2><div class="sub">${T.sub}</div><div class="rule"></div></div>
      ${T.sections.map(s => `<section><h3>${s.h}</h3><ul>${s.items.map(i => `<li>${i}</li>`).join('')}</ul></section>`).join('')}
      <section class="srcs"><p class="src">${T.sources}</p><p class="src">${T.credits}</p></section>
    </div>
    <div class="ft"><button class="btn" data-act="back" data-esc>${T.buttons.back}</button>${again ? `<button class="btn alt" data-act="again">${T.buttons.again}</button>` : ''}</div>`,
    {back, again: Screens.newGame}, 'truth');
}
function togglePause() {
  if (S.mode !== 'play') return;
  // Settings (or the drum's tuning) is open over the paused round: P, Escape and the pause button never resume the
  // round behind it; its own Done and Back lead back to the pause card. The pause and quit cards are kind 'pause'.
  if (S.paused && !overlay.classList.contains('hide') && !card.classList.contains('k-pause')) return;
  S.paused = !S.paused;
  if (S.paused) showPause();
  else { hide(); Screens.resumeAudio(); }
}
// The pause card: Resume, Settings and Quit. The round stays paused (S.paused, so S.clock stands still) through
// Settings and the drum's tuning, which return here; showing the card silences the music again.
function showPause() {
  Screens.pauseAudio();
  show(`<div class="bd"><h2>Paused</h2><div class="sub">The barges wait…</div><div class="rule"></div>${howTo()}</div>
    <div class="ft"><button class="btn big" data-act="go">Resume</button><button class="btn alt" data-act="settings">Settings</button><button class="btn ghost" data-act="home">Quit</button></div>`,
    {go: togglePause, settings: Screens.pauseSettings, home: Screens.quit}, 'pause');
}
// A hidden page pauses play (B.9). During a scene the director suspends the AudioContext until the page returns
// (story.js; a GainNode cannot be paused); S.clock stops by itself because no frames run.
document.addEventListener('visibilitychange', () => { if (document.hidden && S.mode === 'play' && !S.paused) togglePause(); });
