// Draw the oriented image or decoded frame at its original aspect ratio. Never enlarge it.
async function jpeg(source, width, height, edge) {
  if (!width || !height) throw Error('No picture')
  const scale = Math.min(1, edge / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ink = canvas.getContext('2d')
  ink.fillStyle = '#fff'
  ink.fillRect(0, 0, canvas.width, canvas.height)
  ink.drawImage(source, 0, 0, canvas.width, canvas.height)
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

async function frame(file, edge) {
  const video = document.createElement('video'), url = URL.createObjectURL(file)
  video.muted = true
  video.playsInline = true
  let timer
  try {
    await new Promise((ready, fail) => {
      // Some devices can read the container but never deliver a decoded frame.
      timer = setTimeout(() => fail(Error('No frame')), 10000)
      video.onerror = () => fail(Error('Unreadable video'))
      video.onloadedmetadata = () => {
        if (!(video.duration > 0 && Number.isFinite(video.duration))) return fail(Error('Unknown duration'))
        video.currentTime = video.duration > 1 ? 1 : video.duration / 2
      }
      video.onseeked = ready
      video.src = url
    })
    return { ...await jpeg(video, video.videoWidth, video.videoHeight, edge), seconds: video.duration }
  } finally {
    clearTimeout(timer)
    video.onerror = video.onloadedmetadata = video.onseeked = null
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}

// A failed preview must never replace the thumbnail with the original.
export function thumbnail(file) {
  return file.type.startsWith('video/') ? frame(file, 480) : photoJPEG(file, 480)
}
