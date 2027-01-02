// Chosen files sent straight to where they're kept, one after another, keeping the screen on, for a
// blood-web page's adapter. Each goes by sendStraight to `path`, or, where the app has resumable routes at `multipart`, by sendParts
// for video, files over 8 MiB or a resume (`about.resume`, its upload's id). A single part also seals a small video's
// bytes at completion, so a browser can safely recognize a copy on later visits.
//   progress(label, done, total)  how far, for a bar
//   state(s)                      sendParts' 'sending', 'paused' or '' (web/files.js), for pause and resume buttons
//   done(n)                       n of them are there
//   afterUpload(file, id)         what else to send for one that's there, such as its thumbnail; a 401 or 423 from it stops the rest
// Gives the last answer, as { status, body }, or the first that wasn't good.
import { sendStraight, sendParts, PART_BYTES } from './files.js'
import { awake } from './awake.js'

export async function sendChosen(files, { path, about = {}, most, multipart, afterUpload, progress, state = () => {}, done = () => {} }) {
  let answer = { status: 400, body: 'Choose a file first.' }
  awake(true, 'sending') // a phone that locks stops sending
  try {
    if (multipart && about.resume && files.length !== 1) return { status: 400, body: 'Choose just the original file to resume.' }
    for (const [index, file] of files.entries()) {
      const which = files.length > 1 ? ` ${index + 1} of ${files.length}` : ''
      const soFar = n => progress(`Sending${which}… ${n}%. Keep this page open.`, index * 100 + n, files.length * 100)
      soFar(0)
      if (file.size > most) answer = { status: 400, body: `That's over ${(most / 1e9).toFixed(1).replace('.0', '')} GB.` }
      else if (multipart && (about.resume || file.size > PART_BYTES || file.type.startsWith('video/'))) {
        const report = (label, percent) => progress(`${label}${which}`, index * 100 + percent, files.length * 100)
        answer = await sendParts(multipart, file, about.resume, report, s => { awake(s !== 'paused', 'sending'); state(s) })
      } else answer = await sendStraight(path, file, about, soFar)
      if (answer.status < 200 || answer.status >= 300) break
      done(index + 1)
      if (afterUpload) {
        const extra = await afterUpload(file, answer.id)
        if (extra?.status === 401 || extra?.status === 423) { answer = extra; break }
      }
    }
  } catch {
    answer = { status: 502, body: "Couldn't finish sending. Try again." }
  } finally {
    awake(false, 'sending')
  }
  return answer
}
