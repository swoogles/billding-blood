Blood's browser host, from `pkg/ui/web/js` and `pkg/ui/linux/shaders.wgsl.inc` at v0.0.26
(MIT, see LICENSE). Our changes are the lines marked `billding`: `window.js` exposes the app's
events and requests, `host.js` reports each frame, leaves starting to `app.js`, loads `/surface.wasm` from the top of the site, and goes on without the graphics chip if it's lost,
which `render.js` can be asked to do from the start.
