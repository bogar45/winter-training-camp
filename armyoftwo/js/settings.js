'use strict';
/* The Army of Two: player settings (timing calibration and similar).
   Settings.offset: seconds subtracted from input times before judging (positive when the player's taps land late).
   Settings.titleButton(): HTML for an optional button on the title card (use data-act="settings").
   Settings.open(back): show the settings card; call back() to return to the title. */
const Settings = {
  offset: 0,
  titleButton() { return ''; },
  open(back) { back(); }
};
