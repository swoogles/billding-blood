import { keptFile, readRecord, updateRecord } from './files.js'

// Draw the oriented image or decoded frame at its original aspect ratio. Never enlarge it.
function picture(source, width, height, edge) {
  if (!width || !height) throw Error('No picture')
  const scale = Math.min(1, edge / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ink = canvas.getContext('2d')
  if (!(source instanceof HTMLVideoElement)) {
    ink.fillStyle = '#fff'
    ink.fillRect(0, 0, canvas.width, canvas.height)
  }
  ink.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

async function jpeg(source, width, height, edge) {
  const canvas = picture(source, width, height, edge)
  const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.85))
  if (!blob) throw Error('No JPEG')
  return { blob, width, height }
}

export async function photoJPEG(file, edge) {
  const url = URL.createObjectURL(file), img = new Image()
  try {
    img.src = url
    await img.decode()
    return await jpeg(img, img.naturalWidth, img.naturalHeight, edge)
  } finally { URL.revokeObjectURL(url) }
}

async function withVideo(file, draw) {
  const video = document.createElement('video'), url = URL.createObjectURL(file)
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  // Keep an inline rendering surface for mobile decoders, even while paused.
  video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none'
  video.setAttribute('aria-hidden', 'true')
  document.body.append(video)
  function wait(event) {
    return new Promise((ready, fail) => {
      // Some devices can read the container but never deliver a decoded frame.
      const timer = setTimeout(() => fail(Error('No frame')), 10000)
      video.onerror = () => { clearTimeout(timer); fail(Error('Unreadable video')) }
      video[event] = () => { clearTimeout(timer); ready() }
    })
  }
  try {
    video.src = url
    await wait('onloadedmetadata')
    if (!(video.duration > 0 && Number.isFinite(video.duration))) throw Error('Unknown duration')
    return await draw(video, async seconds => {
      video.currentTime = seconds
      await wait('onseeked')
    })
  } finally {
    video.onerror = video.onloadedmetadata = video.onseeked = null
    video.removeAttribute('src')
    video.load()
    video.remove()
    URL.revokeObjectURL(url)
  }
}

function frame(file, edge) {
  return withVideo(file, async (video, seek) => {
    await seek(video.duration > 1 ? 1 : video.duration / 2)
    return { ...await jpeg(video, video.videoWidth, video.videoHeight, edge), seconds: video.duration }
  })
}

let decoding = Promise.resolve()

// A seeked event doesn't guarantee that drawImage can see the decoded frame.
// Retry on a fresh canvas, briefly running the muted decoder if needed.
async function still(video) {
  try {
    for (let attempt = 0; attempt < 8; attempt++) {
      if (attempt === 2) video.play().catch(() => {})
      if (attempt) await new Promise(resolve => {
        const timer = setTimeout(() => {
          if (id != null) video.cancelVideoFrameCallback(id)
          resolve()
        }, 80)
        const id = video.requestVideoFrameCallback?.(() => { clearTimeout(timer); resolve() })
      })
      if (video.readyState < 2) continue
      const canvas = picture(video, video.videoWidth, video.videoHeight, 240)
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] && (pixels[i] < 250 || pixels[i + 1] < 250 || pixels[i + 2] < 250)) {
          return canvas.toDataURL('image/jpeg', 0.8)
        }
      }
    }
    throw Error('No decoded picture')
  } finally { video.pause() }
}

export async function filmstrip(key, version) {
  const id = ['filmstrip', key]
  // Replace strips made before we checked for a decoded picture.
  const usable = value => value?.format === 2 && value.version === version && value.frames?.length === 5
  const cached = await readRecord(id).catch(() => null)
  if (usable(cached)) return cached

  const result = decoding.then(async () => {
    await new Promise(go => {
      if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 1000 })
      else setTimeout(go, 0)
    })
    // Another request may have finished while we waited. Reserve the cache
    // entry before reading the film so sign-out can cancel the write too.
    const token = crypto.randomUUID()
    const entry = await updateRecord(id, old => usable(old) ? old : { token }).catch(() => null)
    if (usable(entry)) return entry
    const file = await keptFile(key)
    if (!file || file.version !== version) return null
    const strip = await withVideo(file.blob, async (video, seek) => {
      const urls = []
      for (const fraction of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        await seek(video.duration * fraction)
        urls.push(await still(video))
      }
      return { format: 2, version, frames: urls, duration: video.duration }
    })
    if (entry) {
      const saved = await updateRecord(id, old => old?.token === token ? strip : undefined).catch(() => null)
      if (saved === undefined) return null
    }
    return strip
  }).catch(() => null)
  decoding = result.then(() => {})
  return result
}

// A failed preview must never replace the thumbnail with the original.
export function thumbnail(file) {
  return file.type.startsWith('video/') ? frame(file, 480) : photoJPEG(file, 480)
}
