'use strict';
/* The Army of Two: the cards (title, round, round complete, victory, defeat, "What Really Happened?", pause) and the
   Story wiring. Owner: W6 (story, text and screens). See aot/contracts.md:
   - B.9, the wiring: title -> prologue -> round 1; after round r's card, interlude r + 1; the epilogue before the
     victory card, the defeat scene before the defeat card; roundIntro(r) sets S.mixTarget; the AudioContext is
     suspended while the page is hidden during a scene; the prologue's "seen" flag (armyoftwo.seenPrologue).
   - B.10, input: cards are DOM buttons in #overlay; a button is blurred after its click (K1); Enter or Space presses
     the card's first .btn (input.js), or the button that has the keyboard focus (here).
   - B.12, the settings button; B.13, the words: every narrative string comes from STORY.text (story-data.js); the
     pause card, the how-to, the stat labels and the gazette's small plural words are this file's own.
   The layout lives in index.html's CSS (R10: it never depends on which serif face loads). touchUI() is in view.js. */
const overlay = document.getElementById('overlay'), card = document.getElementById('card');
const SEEN_KEY = 'armyoftwo.seenPrologue';
// A STORY.text template with {name} placeholders filled from o (placeholders without a value stay as they are).
const fillIn = (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => (k in o ? o[k] : m));
// How far the music strip reaches up from the bottom of the window, in CSS px (the title keeps it free for the warm-up).
function stripPx() { const s = Math.min(innerWidth / W, innerHeight / H); return Math.max(0, Math.round(innerHeight - ((innerHeight - H * s) / 2 + HW_Y * s))); }
// The body of a card fades out at its foot while there is more to scroll to.
function moreHint() { const bd = card.querySelector('.bd'); card.classList.toggle('more', !!bd && bd.scrollHeight - bd.scrollTop - bd.clientHeight > 4); }

// Shows a card. actions maps each data-act to its function. kind (optional, this file's cards): 'title' | 'round' |
// 'done' | 'end' | 'truth' | 'pause', which lays the card out as a scrolling body (.bd) above a row of buttons (.ft).
function show(html, actions, kind) {
  overlay.className = kind ? 'k-' + kind : '';
  overlay.style.setProperty('--strip', stripPx() + 'px');
  document.documentElement.classList.toggle('rm', !!Settings.get('reducedMotion'));
  card.className = kind ? 'card k k-' + kind : 'card';
  card.innerHTML = html; card.scrollTop = 0;
  const h = card.querySelector('h1, h2');
  if (h) { h.id = 'card-h'; card.setAttribute('aria-labelledby', 'card-h'); } else card.removeAttribute('aria-labelledby');
  card.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', e => {
    b.blur();                                             // K1: a focused button must never take a later Space or Enter
    if (overlay.classList.contains('hide')) return;       // a second click while the card fades out does nothing
    initAudio();
    const f = actions && actions[b.dataset.act]; if (f) f(e);
  }));
  const bd = card.querySelector('.bd'); if (bd) bd.addEventListener('scroll', moreHint, {passive: true});
  moreHint();
}
function hide() {
  overlay.classList.add('hide');
  const a = document.activeElement; if (a && a !== document.body && card.contains(a)) a.blur();
}
// The button that has the keyboard focus (Tab) answers Enter and Space itself; with no focus, input.js presses the
// card's first .btn. Repeats never press twice.
card.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const t = e.target;
  if (t && t !== card && t.matches && t.matches('button, [data-act]')) { e.stopPropagation(); if (e.repeat) e.preventDefault(); }
});
addEventListener('resize', () => { overlay.style.setProperty('--strip', stripPx() + 'px'); moreHint(); });

function howTo() {
  return touchUI()
    ? `<div class="how"><b>Fife</b><span>Tap the top music row when a gold note reaches the circle.</span><b>Drum</b><span>Tap the bottom row when a red drum note arrives.</span><b>Run</b><span>Tap a dune on the beach to dash there with your sister.</span><b>Huzzah!</b><span>When the militia meter turns gold, tap it for a Grand Huzzah that frightens every barge.</span></div>`
    : `<div class="how"><b>Fife</b><span><kbd>F</kbd> when a gold note reaches the circle.</span><b>Drum</b><span><kbd>J</kbd> when a red drum note arrives.</span><b>Run</b><span><kbd>←</kbd> <kbd>→</kbd> or <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> to dash between the dunes (or click a dune).</span><b>Huzzah!</b><span>When the militia meter turns gold, press <kbd>Space</kbd> for a Grand Huzzah that frightens every barge.</span><b>Pause</b><span><kbd>P</kbd> or <kbd>Esc</kbd></span></div>`;
}
const bestKey = () => 'armyoftwo.best.' + S.diff;
function saveBest() { S.best = store.get(bestKey(), 0); if (S.score > S.best) { S.best = S.score; store.set(bestKey(), S.best); return true; } return false; }
const bestLine = () => S.best ? `Best score as ${DIFFS[S.diff].name}: ${S.best.toLocaleString()}` : '';

// The title state (contracts.md B.1): coming back from a game (any mode but 'title') starts a fresh one with the
// camera at rest; always the afternoon palette and no mist.
function titleScreen() {
  if (S.mode !== 'title') { resetGame(); S.cam = {x: W / 2, y: HW_Y / 2, z: 1}; S.focus = null; }
  S.mode = 'title'; S.mix = 0; S.fog = 0; S.best = store.get(bestKey(), 0);
  S.boats = [{lane: 0, p: .35, fear: .2, st: 'demo', t: 0, shiver: 0, ph: 1, alpha: 1}, {lane: 2, p: .6, fear: .5, st: 'demo', t: 0, shiver: 0, ph: 2, alpha: 1}];
  const T = STORY.text.title, seen = !!store.get(SEEN_KEY, false);
  show(`<div class="bd">
      <div class="mast"><h1>${T.h1}</h1><div class="sub">${T.sub}</div><div class="rule"></div></div>
      <div class="cols">
        <div class="col">
          <p class="lede">${T.paras[0]}</p>
          ${T.paras.slice(1).map(p => `<p>${p}</p>`).join('')}
          <p class="credit">${T.credit}</p>
          <button class="link truthlink" data-act="truth">${T.truthLink}</button>
        </div>
        <div class="col">
          ${howTo()}
          <p class="warm">Warm up first: ${touchUI() ? 'tap the music rows below' : 'press <kbd>F</kbd> and <kbd>J</kbd>'} to play the tune.</p>
          <div class="diff" role="group" aria-label="Difficulty">${Object.entries(DIFFS).map(([k, d]) => `<button class="pill${S.diff === k ? ' on' : ''}" data-act="d_${k}" aria-pressed="${S.diff === k}">${d.name}<small>${d.blurb}</small></button>`).join('')}</div>
          <p class="best">${bestLine()}</p>
        </div>
      </div>
    </div>
    <div class="ft">
      <button class="btn big" data-act="go">${T.button}</button>
      ${Settings.titleButton()}
      ${seen ? '<button class="link" data-act="skip">Straight to Round 1</button>' : ''}
    </div>`,
    {go: () => { resetGame(); playPrologue(); },
     skip: () => { resetGame(); roundIntro(0); },
     truth: () => truthCard(titleScreen, false),
     settings: () => Settings.open(titleScreen),
     d_recruit: () => setDiff('recruit'), d_veteran: () => setDiff('veteran')}, 'title');
}
// The difficulty pills change in place, so the card keeps its scroll position on a small screen.
function setDiff(k) {
  S.diff = k; store.set('armyoftwo.diff', k); S.best = store.get(bestKey(), 0);
  card.querySelectorAll('.pill').forEach(b => { const on = b.dataset.act === 'd_' + k; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const bl = card.querySelector('.best'); if (bl) bl.textContent = bestLine();
}
// The prologue, then round 1. A full viewing (not skipped) sets the seen flag: later visits offer "Straight to Round 1"
// on the title, and the director may show its skip hint at full strength from the start (narrative 2.9).
function playPrologue() {
  const t0 = S.clock;
  Story.play('prologue', () => {
    const sc = Story.scenes.prologue, len = sc ? sc.len : 0;
    if (len > 0 && S.clock - t0 >= len / (Story.rate || 1) - .25) store.set(SEEN_KEY, true);
    roundIntro(0);
  });
}

function roundIntro(r) {
  S.mode = 'between'; S.round = r; S.e8 = 60 / ROUNDS[r].bpm / 2; S.mixTarget = r;   // R5: blend toward r behind the card
  if (r === 0) S.boats = [];
  const R = STORY.text.rounds[r], RC = STORY.text.roundCard, first = r === 0;
  const pips = [0, 1, 2].map(i => `<i class="${i <= r ? 'on' : ''}"></i>`).join('');
  const words = `<p>${fillIn(RC.count, {n: totalBoats(r)})} ${R.tip}</p>
      <p class="fact">${fillIn(RC.fact, {fact: `<span>${R.fact}</span>`}).replace(/^([^<]*?)\s*<span>/, '<b>$1</b> <span>')}</p>
      <p class="gnote">${R.note}</p>`;
  show(`<div class="bd">
      <div class="kick">${fillIn(RC.kicker, {r: r + 1})}<span class="pips" aria-hidden="true">${pips}</span></div>
      <h2>${R.name}</h2><div class="sub">${R.sub}</div>
      <div class="rule"></div>
      ${first ? `<div class="cols"><div class="col">${words}</div><div class="col">${howTo()}</div></div>` : words}
    </div>
    <div class="ft"><button class="btn big" data-act="go">${RC.button}</button></div>`,
    {go: () => { hide(); startRound(r); }}, first ? 'round wide' : 'round');
}
function endRound() {
  S.notes = []; S.ni = 0;
  const saved = S.schooners.filter(s => !s.burnt).length;
  if (saved === 0) { Story.play('defeat', defeat); return; }
  const bonus = saved * 1500;
  S.score += bonus;
  S.mode = 'between';
  const st = S.stats, last = S.round === 2, tune = Settings.autoTune();
  if (last) { Story.play('epilogue', victory); return; }      // above the fanfare: the epilogue's own music leads
  if (A) fanfare(A.currentTime + .1, [67, 71, 74, 79]);
  const RC = STORY.text.roundComplete, r = S.round;
  show(`<div class="bd">
      <div class="kick">${fillIn(RC.kicker, {r: r + 1})}</div>
      <h2>${RC.h2}</h2>
      <div class="rule"></div>
      <div class="stats">
        <div class="stat"><div class="n">${st.repelled}</div><div class="l">barges turned back</div></div>
        <div class="stat"><div class="n">${saved}/3</div><div class="l">harbor ships saved (+${bonus.toLocaleString()})</div></div>
        <div class="stat"><div class="n">${S.maxCombo}</div><div class="l">longest streak</div></div>
        <div class="stat"><div class="n">${S.score.toLocaleString()}</div><div class="l">score</div></div>
      </div>${tune ? `<p class="small">${tune}</p>` : ''}
    </div>
    <div class="ft"><button class="btn big" data-act="go">${RC.button}</button></div>`,
    {go: () => { hide(); Story.play('interlude' + (r + 1), () => roundIntro(r + 1)); }}, 'done');
}

// The Phantom Gazette (narrative 3.5): a front page made up from the game, and plainly marked as imagined.
function gazette(won) {
  const G = STORY.text.gazette, st = S.stats, saved = S.schooners.filter(s => !s.burnt).length, lost = 3 - saved;
  const yards = Math.max(5, Math.round((1 - st.closest) * 400)), barges = n => n === 1 ? 'barge' : 'barges';
  const head = !won ? G.heads.lost : saved === 3 && st.miss === 0 && st.perfect + st.good > 0 ? G.heads.perfect : saved === 3 ? G.heads.allSaved : st.boss ? G.heads.boss : G.heads.won;
  const L = [fillIn(G.lines.men, {men: Math.max(st.maxMen, 10).toLocaleString()})];
  if (st.closest > .6) L.push(fillIn(G.lines.close, {yards}));
  if (st.panic) L.push(fillIn(G.lines.panic, {n: st.panic, barges: barges(st.panic)}));
  if (st.huzzahs) L.push(fillIn(G.lines.huzzah, {cheers: st.huzzahs === 1 ? 'a thunderous cheer' : st.huzzahs + ' thunderous cheers'}));
  if (st.boss) L.push(G.lines.boss);
  if (st.landed) L.push(fillIn(G.lines.landed, {n: st.landed, barges: barges(st.landed), lost, were: lost === 1 ? 'was' : 'were'}));
  L.push(won ? G.lines.wonEnd : G.lines.lostEnd);
  const date = fillIn(G.dateline, {edition: DIFFS[S.diff].name}).split(' · ').map(s => `<span>${s}</span>`).join('');
  return `<div class="gz"><p class="gkick">${G.kicker}</p><div class="mast">${G.mast}</div><div class="date">${date}</div>
    <div class="head">${head}</div><p class="body">${L.join(' ')}</p><p class="foot">${G.foot}</p></div>`;
}
function victory() {
  S.mode = 'between';   // called as the epilogue's onDone: never leave the game in 'story' (contracts.md B.9)
  const V = STORY.text.victory, rec = saveBest(), st = S.stats, saved = S.schooners.filter(s => !s.burnt).length;
  const hits = st.perfect + st.good, acc = Math.round(100 * hits / Math.max(1, hits + st.miss));
  const html = `<div class="bd">
      <h1>${V.h1}</h1><div class="sub">${V.sub}</div>
      <div class="rule"></div>
      <div class="cols">
        <div class="col">
          <div class="stats grid">
            <div class="stat"><div class="n">${S.score.toLocaleString()}</div><div class="l">${rec ? 'new best score!' : 'final score'}</div></div>
            <div class="stat"><div class="n">${st.repelled}</div><div class="l">barges turned back</div></div>
            <div class="stat"><div class="n">${saved}/3</div><div class="l">harbor ships saved</div></div>
            <div class="stat"><div class="n">${acc}%</div><div class="l">notes in time</div></div>
          </div>
          <p class="teaser">${V.teaser}</p>
        </div>
        <div class="col">${gazette(true)}</div>
      </div>
    </div>
    <div class="ft"><button class="btn" data-act="truth">${V.buttons.truth}</button><button class="btn alt" data-act="again">${V.buttons.again}</button><button class="btn ghost" data-act="home">${V.buttons.home}</button></div>`;
  const acts = {truth: () => truthCard(back), again: () => { resetGame(); roundIntro(0); }, home: titleScreen};
  const back = () => show(html, acts, 'end');
  back();
}
function defeat() {
  const D = STORY.text.defeat, rec = saveBest();
  S.mode = 'between';
  const html = `<div class="bd">
      <h2>${D.h2}</h2><div class="sub">${D.sub}</div>
      <div class="rule"></div>
      <div class="cols">
        <div class="col">
          <div class="stats">
            <div class="stat"><div class="n">${S.score.toLocaleString()}</div><div class="l">${rec ? 'new best score!' : 'score'}</div></div>
            <div class="stat"><div class="n">${S.stats.repelled}</div><div class="l">barges turned back</div></div>
            <div class="stat"><div class="n">${S.round + 1}</div><div class="l">round reached</div></div>
          </div>
          <p class="tip">${D.tip}</p>
        </div>
        <div class="col">${gazette(false)}<p class="real">${D.real}</p></div>
      </div>
    </div>
    <div class="ft"><button class="btn" data-act="again">${D.buttons.again}</button><button class="btn alt" data-act="truth">${D.buttons.truth}</button><button class="btn ghost" data-act="home">${D.buttons.home}</button></div>`;
  const acts = {again: () => { resetGame(); roundIntro(0); }, truth: () => truthCard(back), home: titleScreen};
  const back = () => show(html, acts, 'end');
  back();
}
// "What Really Happened?" (narrative 3.8): the record, the story and the game, then the sources. back() returns to the
// card it came from; again (default true) offers Play Again (not from the title, where the prologue has not played).
function truthCard(back, again = true) {
  const T = STORY.text.truth;
  show(`<div class="hd"><h2>${T.title}</h2><div class="sub">${T.sub}</div><div class="rule"></div></div>
    <div class="bd truth" tabindex="0">
      ${T.sections.map(s => `<section><h3>${s.h}</h3><ul>${s.items.map(i => `<li>${i}</li>`).join('')}</ul></section>`).join('')}
      <p class="src">${T.sources}</p><p class="src">${T.credits}</p>
    </div>
    <div class="ft"><button class="btn" data-act="back">${T.buttons.back}</button>${again ? `<button class="btn alt" data-act="again">${T.buttons.again}</button>` : ''}</div>`,
    {back, again: () => { resetGame(); roundIntro(0); }}, 'truth');
}
function togglePause() {
  if (S.mode !== 'play') return;
  S.paused = !S.paused;
  if (S.paused) {
    if (A) A.suspend();
    show(`<div class="bd"><h2>Paused</h2><div class="sub">The barges wait…</div><div class="rule"></div>${howTo()}</div>
      <div class="ft"><button class="btn big" data-act="go">Resume</button><button class="btn ghost" data-act="home">Quit</button></div>`,
      {go: togglePause, home: () => { S.paused = false; titleScreen(); }}, 'pause');
  } else { hide(); if (A) A.resume(); }
}
// A hidden page pauses play; during a scene it suspends the AudioContext instead (B.9: a GainNode cannot be paused,
// and one-shots already scheduled would play muted or late). S.clock stops by itself, as no frames run; on return the
// cues go on from the scene time.
let sceneAudioHeld = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (S.mode === 'play' && !S.paused) togglePause();
    else if (S.mode === 'story' && A && A.state === 'running') { A.suspend(); sceneAudioHeld = true; }
  } else if (sceneAudioHeld) {
    sceneAudioHeld = false;
    if (A && !S.paused) A.resume();
  }
});
