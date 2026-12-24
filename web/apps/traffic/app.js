// The highway is the front page. A scene in the address is one of the small roads, which the Blood module draws (client/traffic.blood).
if (new URLSearchParams(location.search).get('scene')) {
  const { begin } = await import('/page.js')
  begin({ app: 'traffic', keys: { scene: 'scene' } })
} else await import('/highway.js')
