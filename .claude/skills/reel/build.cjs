// Frame list for ffmpeg from a recording: node build.cjs <dir>  (reads <dir>/frames.json, writes <dir>/list.txt)
// The screencast sends a frame only when the page changes, so a long gap is a still picture and keeps
// its length; only a jump over a cut is shortened. cut: [start, end, ...] pairs; speed: [start, end, factor].
const fs = require('fs')
const path = require('path')
const dir = path.resolve(process.argv[2])
const { frames: all, cut, speed = [] } = JSON.parse(fs.readFileSync(path.join(dir, 'frames.json')))
const inCut = (t) => { for (let i = 0; i < cut.length; i += 2) if (t > cut[i] && t < cut[i + 1]) return true; return false }
const frames = all.filter((f) => !inCut(f.t))
let s = 'ffconcat version 1.0\n'
frames.forEach((f, i) => {
  const next = frames[i + 1]
  let d = next ? next.t - f.t : 1.5 // the last picture (end card) stays on screen
  if (next && cut.some((c) => c > f.t && c < next.t)) d = 1 / 30
  const sp = speed.find(([a, b]) => f.t >= a && f.t < b)
  if (sp) d /= sp[2]
  s += `file ${f.file}\nduration ${d.toFixed(4)}\n`
})
s += `file ${frames.at(-1).file}\n`
fs.writeFileSync(path.join(dir, 'list.txt'), s)
console.log(path.basename(dir), 'kept', frames.length, 'of', all.length)
