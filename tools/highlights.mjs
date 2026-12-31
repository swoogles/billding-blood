// Reads highlights/posts, and checks that each one's code is in the source where it says, at the commit it says.
// The links' line numbers come from that, so nobody counts lines and a link never stops meaning the same code.
//   node tools/highlights.mjs     says what's wrong with them, if anything
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const FROM = 'highlights/posts', REPO = 'https://github.com/swoogles/billding-blood'
const MOST_LINES = 18, MOST_ACROSS = 170, MOST_WORDS = 70

const source = (path, commit) => {
  try { return execFileSync('git', ['show', `${commit}:${path}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }).split('\n') }
  catch { throw Error(`there's no ${path} at ${commit}. Commit the code first, or fetch more history`) }
}
const dedented = lines => {
  const least = Math.min(...lines.filter(l => l.trim()).map(l => l.search(/\S/)))
  return lines.map(l => l.slice(least).trimEnd())
}
// Where `part` begins in `all` at or after `from`, however far in it's written there.
function find(all, part, from) {
  const want = dedented(part).join('\n')
  for (let i = from; i + part.length <= all.length; i++) {
    const here = all.slice(i, i + part.length)
    if (here[0].trim() === part[0].trim() && dedented(here).join('\n') === want) return i
  }
  return -1
}

function read(file) {
  const m = /^# (.+)\n((?:\w+: .+\n)+)\n([\s\S]+?)\n\n```blood\n([\s\S]+?)\n```\s*$/.exec(fs.readFileSync(`${FROM}/${file}`, 'utf8'))
  if (!m) throw Error("it isn't a title, app: and source:, why it's good, then one ```blood block. Copy another one's shape")
  const [, title, head, about, code] = m, facts = Object.fromEntries(head.trim().split('\n').map(l => l.split(/: (.+)/)))
  const name = /^(\d{4}-\d\d-\d\d)-([a-z0-9-]+)\.md$/.exec(file), at = /^(\S+)@([0-9a-f]{7,40})$/.exec(facts.source ?? '')
  if (!name) throw Error('its name should be like 2026-12-23-what-it-shows.md')
  if (!facts.app) throw Error('it needs an app:')
  if (!at) throw Error('its source: should be like server/db.blood@370cf54')
  const lines = code.split('\n'), words = about.split(/\s+/).length
  if (lines.length > MOST_LINES || lines.some(l => l.length > MOST_ACROSS)) throw Error(`its code should be ${MOST_LINES} lines at most, none over ${MOST_ACROSS} letters: it has a phone's screen to fit`)
  if (words > MOST_WORDS) throw Error(`it says ${words} words about the code. ${MOST_WORDS} is plenty`)
  // A line of just … stands for some left out.
  const all = source(at[1], at[2])
  let first = 0, end = 0
  for (const part of code.split(/\n\s*…\n/).map(p => p.split('\n'))) {
    const i = find(all, part, end)
    if (i < 0) throw Error(`this isn't in ${at[1]} at ${at[2]}:\n${part.join('\n')}`)
    if (!end) first = i + 1
    end = i + part.length
  }
  return { id: name[2], title, app: facts.app, date: name[1], about: about.replace(/\n(?!\n)/g, ' ').trim(), code, file: at[1], link: `${REPO}/blob/${at[2]}/${at[1]}#L${first}-L${end}` }
}

/** Every highlight, newest first. */
export function highlights() {
  const bad = [], all = []
  for (const file of fs.readdirSync(FROM).filter(f => f.endsWith('.md')).sort().reverse()) {
    try { all.push(read(file)) } catch (e) { bad.push(`${FROM}/${file}: ${e.message}`) }
  }
  const ids = all.map(h => h.id)
  for (const id of ids.filter((id, i) => ids.indexOf(id) !== i)) bad.push(`two highlights are called ${id}`)
  if (bad.length) throw Error(bad.join('\n'))
  return all
}

// The code says where a highlight happens on screen: a page draws `"data-shine", "its-id"` with a count that goes up each time it
// happens (web/shine.js), or several ids apart by spaces when it took several. Only a highlight that's been written up can shine, so
// the posts are the line between what's worth pointing out and what isn't.
const SHINE = /"data-shine", "([^"]*)"/g

/** What the bar needs of each highlight the code shines, by id: its title, what it's about, and its code on GitHub. */
export function shone(all = highlights()) {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', '*.blood'], { encoding: 'utf8' }).split('\n')
    // Not another checkout inside this one.
    .filter(f => f && !fs.existsSync(`${f.split('/')[0]}/.git`) && fs.existsSync(f))
  const out = {}, bad = []
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8')
    for (const m of text.matchAll(SHINE)) {
      const line = text.slice(0, m.index).split('\n').length, ids = m[1].split(' ').filter(Boolean)
      if (!ids.length) bad.push(`${file}:${line}: shines nothing`)
      for (const id of ids) {
        const h = all.find(h => h.id === id)
        if (h) out[h.id] = { title: h.title, about: h.about, link: h.link }
        else bad.push(`${file}:${line}: shines "${id}", but there's no highlights/posts/<date>-${id}.md`)
      }
    }
  }
  if (bad.length) throw Error(bad.join('\n'))
  return out
}

/** web/shine.js at `to`, knowing each highlight the code shines. */
export function shineAt(to) {
  fs.writeFileSync(to, fs.readFileSync('web/shine.js', 'utf8').replace('const SHONE = {}', `const SHONE = ${JSON.stringify(shone())}`))
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const all = highlights()
    console.log(`${all.length} highlights, all where they say, ${Object.keys(shone(all)).length} shown in the apps`)
  } catch (e) { console.error(e.message); process.exit(1) }
}
