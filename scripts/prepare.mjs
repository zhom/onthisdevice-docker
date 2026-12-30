#!/usr/bin/env node
/**
 * Turns the static build of the site into the files of the image:
 *
 *   node scripts/prepare.mjs <site folder>
 *
 *   build/heavy  models and engines (one image layer that rarely changes)
 *   build/pages  all other files
 *   build/conf   site.conf for nginx, from the site's _headers and _redirects
 *
 * A copy on somebody's own server must report to nobody, so this also removes the page view
 * counter of onthisdevice.com and stops when the build could send something elsewhere.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import zlib from 'node:zlib'
import { checkPolicy, checkText, removeCounter } from './privacy.mjs'
import { siteConf } from './site-conf.mjs'

const gzip = promisify(zlib.gzip)
const site = path.resolve(process.argv[2] ?? 'site')
const dist = path.join(site, 'dist')
if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error(`No build in ${dist}. Run "npm ci && npm run build:ci" in ${site} first.`)
  process.exit(1)
}

const OUT = path.resolve('build')
const ROOT = 'srv/site'
const HEAVY = /^(models|ort|ocr|ffmpeg)\//
/** Share cards: the pages link them with the full address on onthisdevice.com, never here. */
const UNUSED = /^(og\/|_headers$|_redirects$)/
const TEXT = /\.(html|js|mjs|css|json|svg|xml|txt|tsv|webmanifest|wasm|bin)$/

/** The date of a file is part of its ETag. Pages get the date of the site's commit. */
const committed = Number(execFileSync('git', ['-C', site, 'log', '-1', '--format=%ct'], { encoding: 'utf8' }))
/** A fixed date keeps the layer of the models identical from one image to the next. */
const FIXED = Date.UTC(2026, 0, 1) / 1000

fs.rmSync(OUT, { recursive: true, force: true })
const files = fs
  .readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => path.relative(dist, path.join(e.parentPath, e.name)))
  .filter((f) => !UNUSED.test(f))
  .sort()

const headers = fs.readFileSync(path.join(dist, '_headers'), 'utf8')
const problems = checkPolicy(headers)
const counters = new Set()
const sizes = { heavy: 0, pages: 0 }

async function place(file) {
  const heavy = HEAVY.test(file)
  const target = path.join(OUT, heavy ? 'heavy' : 'pages', ROOT, file)
  let data = await fs.promises.readFile(path.join(dist, file))
  if (file.endsWith('.html')) {
    const { html, removed } = removeCounter(data.toString('utf8'))
    for (const src of removed) counters.add(src)
    if (removed.length) data = Buffer.from(html)
  }
  if (!heavy && /\.(html|js|mjs)$/.test(file)) problems.push(...checkText(file, data.toString('utf8')))
  let name = target
  if (TEXT.test(file)) {
    const packed = await gzip(data, { level: 9 })
    if (packed.length < data.length * 0.95 || file.endsWith('.html')) {
      data = packed
      name = `${target}.gz`
    }
  }
  await fs.promises.mkdir(path.dirname(name), { recursive: true })
  await fs.promises.writeFile(name, data, { mode: 0o644 })
  const date = heavy ? FIXED : committed
  await fs.promises.utimes(name, date, date)
  sizes[heavy ? 'heavy' : 'pages'] += data.length
}

const queue = [...files]
await Promise.all(Array.from({ length: 16 }, async () => {
  for (let file; (file = queue.shift()); ) await place(file)
}))

for (const src of counters) {
  const file = path.join(OUT, 'pages', ROOT, src)
  for (const name of [file, `${file}.gz`]) fs.rmSync(name, { force: true })
}
// The checks above also saw the file of the counter.
const left = problems.filter((p) => ![...counters].some((src) => p.startsWith(`${src.slice(1)}:`)))
if (left.length) {
  for (const p of left.slice(0, 40)) console.error(p)
  console.error(`${left.length} problems: this build could send something to somebody. No image.`)
  process.exit(1)
}

/** Folder dates go into the layers too. */
function date(dir, time) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) date(path.join(dir, e.name), time)
  fs.utimesSync(dir, time, time)
}
date(path.join(OUT, 'heavy'), FIXED)
date(path.join(OUT, 'pages'), committed)

fs.mkdirSync(path.join(OUT, 'conf'))
fs.writeFileSync(
  path.join(OUT, 'conf/site.conf'),
  siteConf({ headers, redirects: fs.readFileSync(path.join(dist, '_redirects'), 'utf8'), files }),
)
const mb = (n) => `${(n / 1e6).toFixed(0)} MB`
console.log(`${files.length} files: models and engines ${mb(sizes.heavy)}, pages ${mb(sizes.pages)}`)
console.log(counters.size ? `Removed the page counter: ${[...counters].join(', ')}` : 'This build has no page counter.')
