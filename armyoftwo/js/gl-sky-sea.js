'use strict';
/* The Army of Two: WebGL sky and sea.
   SkySea.draw(c, P, t, cam) is called by render() inside the camera transform (world units, 1280x610 world).
   cam = {x, y, z}: the world point at the view centre and the zoom. Return true if the sky and sea were drawn;
   return false to fall back to the Canvas 2D painter (drawSky + drawSea). This stub always falls back. */
const SkySea = {
  ok: false,
  draw(c, P, t, cam) { return false; }
};
