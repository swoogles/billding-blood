// The highway is the front page. The small roads are the blood-web page at /next/ (apps/traffic): an old address of one comes there.
const scene = new URLSearchParams(location.search).get('scene')
if (scene) location.replace(`/next/index.html${location.search}${location.hash}`)
else await import('/highway.js')
