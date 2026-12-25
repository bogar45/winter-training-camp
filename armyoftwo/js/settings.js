'use strict';
/* The Army of Two: player settings (timing calibration and similar). Owner: W4 (controls, timing and audio).
   Contracts (aot/contracts.md B.12):
   Settings.get(k) / Settings.set(k, v): stored in localStorage under 'armyoftwo.settings' (keys and defaults in DEF).
   Settings.inputOffset(): seconds subtracted from input times before judging (+ = the player's taps land late).
   Settings.audioOffset(): seconds of output latency the device does not report (+ = queue sounds earlier by this much).
   Settings.offset: the old name for inputOffset() in seconds (kept for old callers).
   Settings.titleButton(): HTML for an optional button on the title card (use data-act="settings").
   Settings.open(back): show the settings card; call back() to return to the card it came from.
   Settings.calibrate(back): the "Tune your drum" screen (mode 'calibrate'); call back() when done. Stub: back().
   Settings.autoTune(): called by endRound() after each round; may nudge inputOffsetMs from S.stats.errs (C3) and
   returns a short period-voice note for the round card, or '' (stub: '').
   DEF.reducedMotion follows the system's prefers-reduced-motion until the player sets it; storyRate 1 or .8 is the
   cutscene reading speed (Story.rate). The settings cards inject their own <style> (index.html is not W4's). */
const Settings = {
  DEF: {inputOffsetMs: 0, audioOffsetMs: 0, volume: 1, quality: 'auto', storyRate: 1,
    reducedMotion: (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })()},
  KEY: 'armyoftwo.settings',
  v: null,
  load() { if (!this.v) this.v = Object.assign({}, this.DEF, store.get(this.KEY, {})); return this.v; },
  get(k) { const v = this.load()[k]; return v === undefined ? this.DEF[k] : v; },
  set(k, val) { this.load()[k] = val; const o = store.get(this.KEY, {}); o[k] = val; store.set(this.KEY, o); },   // only keys the player set
  inputOffset() { return (this.get('inputOffsetMs') || 0) / 1000; },
  audioOffset() { return (this.get('audioOffsetMs') || 0) / 1000; },
  get offset() { return this.inputOffset(); },
  set offset(sec) { this.set('inputOffsetMs', sec * 1000); },
  titleButton() { return ''; },
  open(back) { back(); },
  calibrate(back) { back(); },
  autoTune() { return ''; }
};
