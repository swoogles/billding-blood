// A page's {{>name}} lines, each replaced by web/parts/name.html, whose own {{>…}} lines are filled in the same way.
import fs from 'node:fs'

export const withParts = text => text.replace(/\{\{>(\w+)\}\}\n/g, (_, part) => withParts(fs.readFileSync(`web/parts/${part}.html`, 'utf8')))

// web/parts/share-in.js, with its cap from the app's app.json (`shareMost`: the most one shared file may be, in bytes). An app that takes
// files from the share sheet (`"share": "files"`) needs one; any other has none, so its worker refuses every file it's sent.
export const shareInFor = (about, folder) => {
  if (about.share === 'files' && !(about.shareMost > 0)) throw Error(`${folder}/app.json takes files from the share sheet, so it needs shareMost`)
  return fs.readFileSync('web/parts/share-in.js', 'utf8').replace("'SHARE_MOST'", String(about.shareMost ?? 0))
}
