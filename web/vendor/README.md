Blood's browser host, from `pkg/ui/web/js` and `pkg/ui/linux/shaders.wgsl.inc` at v0.0.19
(MIT, see LICENSE). Our changes are the lines marked `billding`: `window.js` exposes the app's
events and requests, and `host.js` reports each frame and leaves starting to `app.js`.
