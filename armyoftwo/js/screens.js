'use strict';
/* The Army of Two: cards and screens (title, round, end, pause). Owner: W6 (story, text and screens).
   See aot/contracts.md B.9 (the Story wiring), B.13 (text ownership), show()/hide(). touchUI() is in view.js. */
const overlay = document.getElementById('overlay'), card = document.getElementById('card');
function show(html, actions) {
  card.innerHTML = html; overlay.classList.remove('hide');
  card.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => { initAudio(); actions[b.dataset.act](); }));
}
function hide() { overlay.classList.add('hide'); }
function howTo() {
  return touchUI()
    ? `<div class="how"><b>Fife</b><span>Tap the top music row when a gold note reaches the circle.</span><b>Drum</b><span>Tap the bottom row when a red drum note arrives.</span><b>Run</b><span>Tap a dune on the beach to dash there with your sister.</span><b>Huzzah!</b><span>When the militia meter turns gold, tap it for a Grand Huzzah that frightens every barge.</span></div>`
    : `<div class="how"><b>Fife</b><span><kbd>F</kbd> when a gold note reaches the circle.</span><b>Drum</b><span><kbd>J</kbd> when a red drum note arrives.</span><b>Run</b><span><kbd>←</kbd> <kbd>→</kbd> or <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> to dash between the dunes (or click a dune).</span><b>Huzzah!</b><span>When the militia meter turns gold, press <kbd>Space</kbd> for a Grand Huzzah that frightens every barge.</span><b>Pause</b><span><kbd>P</kbd> or <kbd>Esc</kbd></span></div>`;
}
// The title state (contracts.md B.1): coming back from a game (any mode but 'title') starts a fresh one with the
// camera at rest; always the afternoon palette and no mist.
function titleScreen() {
  if (S.mode !== 'title') { resetGame(); S.cam = {x: W / 2, y: HW_Y / 2, z: 1}; S.focus = null; }
  S.mode = 'title'; S.mix = 0; S.fog = 0; S.best = store.get(bestKey(), 0);
  S.boats = [{lane: 0, p: .35, fear: .2, st: 'demo', t: 0, shiver: 0, ph: 1, alpha: 1}, {lane: 2, p: .6, fear: .5, st: 'demo', t: 0, shiver: 0, ph: 2, alpha: 1}];
  show(`<h1>The Army of Two</h1>
    <div class="sub">Scituate Harbor, Massachusetts · 1814</div>
    <div class="rule"></div>
    <p>A British warship has anchored off Scituate. Her barges, full of redcoats, are rowing for the harbor to burn the town's ships.</p>
    <p>The men are away. Only the lighthouse keeper's daughters, <b>Rebecca</b> and <b>Abigail Bates</b>, are watching from the dunes, with a fife and a drum.</p>
    <p>Play <i>Yankee Doodle</i> in time. Every good note makes the redcoats believe a whole army of militia is hiding in the cedars. Scare each barge before it reaches the beach.</p>
    ${howTo()}
    <div class="small" style="margin:-6px 0 12px">Warm up first: ${touchUI() ? 'tap the music rows below' : 'press <kbd>F</kbd> and <kbd>J</kbd>'} to play the tune.</div>
    <div class="diff">${Object.entries(DIFFS).map(([k, d]) => `<button class="pill${S.diff === k ? ' on' : ''}" data-act="d_${k}">${d.name}<small>${d.blurb}</small></button>`).join('')}</div>
    <button class="btn" data-act="go">Sound the Alarm</button>
    ${Settings.titleButton()}
    ${S.best ? `<div class="small">Best score as ${DIFFS[S.diff].name}: ${S.best.toLocaleString()}</div>` : ''}`,
    {go: () => { resetGame(); startIntro(); }, settings: () => Settings.open(titleScreen),
     d_recruit: () => { S.diff = 'recruit'; store.set('armyoftwo.diff', S.diff); titleScreen(); },
     d_veteran: () => { S.diff = 'veteran'; store.set('armyoftwo.diff', S.diff); titleScreen(); }});
}
function startIntro() { Story.play('prologue', () => roundIntro(0)); }
function roundIntro(r) {
  S.mode = 'between'; S.round = r; S.e8 = 60 / ROUNDS[r].bpm / 2;
  if (r === 0) S.boats = [];
  const R = ROUNDS[r];
  show(`<div class="sub">Round ${r + 1} of 3</div><h2>${R.name}</h2><div class="sub">${R.sub}</div>
    <div class="rule"></div>
    <p>${totalBoats(r)} barges will row for the harbor. ${R.tip}</p>
    <button class="btn" data-act="go">Strike Up the Tune</button>`,
    {go: () => { hide(); startRound(r); }});
}
function endRound() {
  S.notes = []; S.ni = 0;
  const saved = S.schooners.filter(s => !s.burnt).length;
  if (saved === 0) { defeat(); return; }
  const bonus = saved * 1500;
  S.score += bonus;
  S.mode = 'between';
  if (A) fanfare(A.currentTime + .1, [67, 71, 74, 79]);
  const st = S.stats;
  const last = S.round === 2, tune = Settings.autoTune();
  if (last) { victory(); return; }
  show(`<div class="sub">Round ${S.round + 1} complete</div><h2>The barges turn back!</h2>
    <div class="rule"></div>
    <div class="stats">
      <div class="stat"><div class="n">${st.repelled}</div><div class="l">barges repelled</div></div>
      <div class="stat"><div class="n">${saved}/3</div><div class="l">ships saved (+${bonus.toLocaleString()})</div></div>
      <div class="stat"><div class="n">${S.maxCombo}</div><div class="l">longest streak</div></div>
      <div class="stat"><div class="n">${S.score.toLocaleString()}</div><div class="l">score</div></div>
    </div>${tune ? `<p class="small">${tune}</p>` : ''}
    <button class="btn" data-act="go">Onward</button>`,
    {go: () => roundIntro(S.round + 1)});
}
const bestKey = () => 'armyoftwo.best.' + S.diff;
function saveBest() { S.best = store.get(bestKey(), 0); if (S.score > S.best) { S.best = S.score; store.set(bestKey(), S.best); return true; } return false; }
function gazette(won) {
  const st = S.stats, saved = S.schooners.filter(s => !s.burnt).length, yards = Math.max(5, Math.round((1 - st.closest) * 400));
  let head;
  if (!won) head = 'Fire in Scituate Harbor';
  else if (saved === 3 && st.miss === 0) head = 'Not One Note Astray! Redcoats Flee';
  else if (saved === 3) head = 'Not a Ship Lost at Scituate';
  else if (st.boss) head = "Admiral's Barge Flees Scituate";
  else head = 'Redcoats Routed at Scituate';
  const L = [];
  L.push(`Officers aboard <i>La Hogue</i> put the hidden American force at no fewer than <b>${Math.max(st.maxMen, 10).toLocaleString()} men</b>.`);
  if (st.closest > .6) L.push(`One barge came within <b>${yards} yards</b> of the beach before its crew lost their nerve.`);
  if (st.panic) L.push(`<b>${st.panic}</b> ${st.panic === 1 ? 'barge' : 'barges'} turned back in a panic after seeing comrades flee.`);
  if (st.huzzahs) L.push(`Witnesses report ${st.huzzahs === 1 ? 'a thunderous cheer' : st.huzzahs + ' thunderous cheers'} rolling over the dunes.`);
  if (st.boss) L.push(`The Admiral's own barge was seen beating a hasty retreat.`);
  if (st.landed) L.push(`${st.landed} ${st.landed === 1 ? 'barge' : 'barges'} reached the shore, and ${3 - saved} of the town's ships ${3 - saved === 1 ? 'was' : 'were'} lost to fire.`);
  L.push(won ? 'Of the musicians responsible, nothing is yet known.' : 'Townsfolk say a fife was heard, but the redcoats grew bold.');
  return `<div class="gazette"><div class="mast">The South Shore Gazette</div><div class="date">Scituate, September 1814 · ${DIFFS[S.diff].name} edition</div><div class="head">${head}</div><p>${L.join(' ')}</p></div>`;
}
function victory() {
  S.mode = 'between';   // called as the epilogue's onDone: never leave the game in 'story' (contracts.md B.9)
  const rec = saveBest(), st = S.stats, saved = S.schooners.filter(s => !s.burnt).length;
  const hits = st.perfect + st.good, acc = Math.round(100 * hits / Math.max(1, hits + st.miss));
  show(`<h1>Huzzah!</h1><div class="sub">La Hogue weighs anchor and sails away</div>
    <div class="rule"></div>
    <div class="stats">
      <div class="stat"><div class="n">${S.score.toLocaleString()}</div><div class="l">${rec ? 'new best score!' : 'final score'}</div></div>
      <div class="stat"><div class="n">${st.repelled}</div><div class="l">barges repelled</div></div>
      <div class="stat"><div class="n">${saved}/3</div><div class="l">ships saved</div></div>
      <div class="stat"><div class="n">${acc}%</div><div class="l">notes in time</div></div>
    </div>
    ${gazette(true)}
    <p><b>The true story.</b> In June 1814, during the War of 1812, British sailors raided Scituate Harbor and burned ten ships. Later that year the warship HMS <i>La Hogue</i> returned. Rebecca and Abigail Bates, the daughters of lighthouse keeper Simeon Bates, saw the barges coming and had no time to fetch help.</p>
    <p>So they hid behind the cedars and dunes with a fife and a drum and played <i>Yankee Doodle</i> as loudly as they could. The British heard what sounded like a militia marching to the shore and rowed back to their ship. People in Scituate have called the sisters "The American Army of Two" ever since. You can still visit Scituate Light today.</p>
    <button class="btn" data-act="again">Play Again</button><button class="btn alt" data-act="home">Title</button>`,
    {again: () => { resetGame(); roundIntro(0); }, home: titleScreen});
}
function defeat() {
  const rec = saveBest();
  S.mode = 'between';
  show(`<h2>The harbor burns</h2><div class="sub">Too many barges reached the beach</div>
    <div class="rule"></div>
    <div class="stats">
      <div class="stat"><div class="n">${S.score.toLocaleString()}</div><div class="l">${rec ? 'new best score!' : 'score'}</div></div>
      <div class="stat"><div class="n">${S.stats.repelled}</div><div class="l">barges repelled</div></div>
      <div class="stat"><div class="n">${S.round + 1}</div><div class="l">round reached</div></div>
    </div>
    ${gazette(false)}
    <p>Tip: run to the dune in front of the closest barge. Your music frightens the boat straight ahead far more than the ones down the beach.</p>
    <button class="btn" data-act="again">Try Again</button><button class="btn alt" data-act="home">Title</button>`,
    {again: () => { resetGame(); roundIntro(0); }, home: titleScreen});
}
function togglePause() {
  if (S.mode !== 'play') return;
  S.paused = !S.paused;
  if (S.paused) {
    if (A) A.suspend();
    show(`<h2>Paused</h2><div class="sub">The barges wait…</div><div class="rule"></div>${howTo()}<button class="btn" data-act="go">Resume</button><button class="btn alt" data-act="home">Quit</button>`,
      {go: togglePause, home: () => { S.paused = false; titleScreen(); }});
  } else { hide(); if (A) A.resume(); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && S.mode === 'play' && !S.paused) togglePause(); });
