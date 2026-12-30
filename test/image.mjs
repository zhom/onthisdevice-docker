#!/usr/bin/env node
/**
 * Tests a running container:
 *
 *   node test/image.mjs --base http://192.168.1.10:8080 --site site
 *
 * Use an address that is not localhost: a browser gives localhost the rights of https, and the
 * pages must also work without them. `--site` is the site folder that the image was made from. The
 * folder build/ of scripts/prepare.mjs must be there too.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import zlib from 'node:zlib'
import { chromium } from 'playwright'

const args = process.argv.slice(2)
const flag = (name) => {
  const at = args.indexOf(`--${name}`)
  if (at < 0) throw new Error(`--${name} is missing. Example: --base http://192.168.1.10:8080 --site site`)
  return args[at + 1]
}
const BASE = new URL(flag('base')).origin
const [HEADERS, REDIRECTS] = ['_headers', '_redirects'].map((f) => fs.readFileSync(path.join(flag('site'), 'public', f), 'utf8'))

/** One request with exactly these headers, and no redirect or unpacking. */
const ask = (url, headers = {}, method = 'GET') =>
  new Promise((resolve, reject) => {
    http
      .request(BASE + url, { method, headers }, (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
      })
      .on('error', reject)
      .end()
  })

for (let i = 0; ; i++) {
  if (await ask('/robots.txt').then((r) => r.status === 200, () => false)) break
  if (i > 50) throw new Error(`No answer from ${BASE}`)
  await new Promise((r) => setTimeout(r, 200))
}

const HEAVY = 'build/heavy/srv/site'
const PAGES = 'build/pages/srv/site'
const packedPage = (file) => zlib.gunzipSync(fs.readFileSync(path.join(PAGES, `${file}.gz`)))
const model = fs.readdirSync(path.join(HEAVY, 'models'), { recursive: true }).find((f) => f.endsWith('.onnx.part0'))
const script = fs.readdirSync(path.join(PAGES, '_astro')).find((f) => f.endsWith('.js.gz')).slice(0, -3)

const CHECKS = {
  'the headers of the site are on a page': async () => {
    const { headers } = await ask('/merge-pdf')
    const wanted = HEADERS.split('\n/_astro/')[0].matchAll(/^ {2}([\w-]+): (.+)$/gm)
    let count = 0
    for (const [, name, value] of wanted) {
      assert.equal(headers[name.toLowerCase()], value.replace('; upgrade-insecure-requests', ''), name)
      count++
    }
    assert.ok(count >= 5)
    assert.match(headers['content-security-policy'], /connect-src 'self' blob: data:;/)
    assert.equal(headers['cache-control'], 'public, max-age=0, must-revalidate')
    assert.equal(headers['content-type'], 'text/html; charset=utf-8')
  },
  'hashed files are cached for a year': async () => {
    const { status, headers } = await ask(`/_astro/${script}`)
    assert.equal(status, 200)
    assert.equal(headers['cache-control'], 'public, max-age=31536000, immutable')
    assert.match(headers['content-type'], /^text\/javascript/)
  },
  'a page comes packed or plain': async () => {
    const [packed, plain] = await Promise.all([ask('/merge-pdf', { 'accept-encoding': 'gzip' }), ask('/merge-pdf')])
    assert.equal(packed.headers['content-encoding'], 'gzip')
    assert.equal(plain.headers['content-encoding'], undefined)
    assert.ok(plain.body.equals(packedPage('merge-pdf/index.html')))
    assert.ok(packed.body.length < plain.body.length / 2)
  },
  'a known page is not sent twice': async () => {
    const { headers } = await ask('/merge-pdf', { 'accept-encoding': 'gzip' })
    assert.equal((await ask('/merge-pdf', { 'accept-encoding': 'gzip', 'if-none-match': headers.etag })).status, 304)
  },
  'page addresses have no trailing slash': async () => {
    for (const [from, to] of [['/merge-pdf/?a=1', '/merge-pdf?a=1'], ['/merge-pdf/index.html', '/merge-pdf'], ['/index.html', '/'], ['/es/merge-pdf/', '/es/merge-pdf']]) {
      const res = await ask(from)
      assert.deepEqual([res.status, res.headers.location], [307, to], from)
    }
  },
  'redirects of the site work': async () => {
    const res = await ask('/tools/merge-pdf')
    assert.deepEqual([res.status, res.headers.location], [301, '/merge-pdf'])
    const other = await ask('/tools//example.com')
    assert.equal(other.headers.location, '/example.com')
    const exact = [...REDIRECTS.matchAll(/^(\/[^\s*:]*)\s+(\/\S*)\s+(30[12])$/gm)]
    for (const [, from, to, status] of exact) {
      const answer = await ask(from)
      assert.deepEqual([from, answer.status, answer.headers.location], [from, Number(status), to])
    }
  },
  'a missing page is the 404 page of the site': async () => {
    for (const url of ['/no-such-tool', '/no/such/', '/_headers', '/_astro/none.js']) {
      const res = await ask(url)
      assert.equal(res.status, 404, url)
      assert.ok(res.body.equals(packedPage('404.html')), url)
      assert.equal(res.headers['cache-control'], 'no-store', url)
      assert.ok(res.headers['content-security-policy'], url)
    }
    if (!fs.existsSync(path.join(PAGES, 'es/404.html.gz'))) return
    const spanish = await ask('/es/no-such-tool')
    assert.equal(spanish.status, 404)
    assert.ok(spanish.body.equals(packedPage('es/404.html')))
  },
  'a part of a model file can be asked for': async () => {
    const res = await ask(`/models/${model}`, { range: 'bytes=100-199' })
    assert.equal(res.status, 206)
    assert.ok(res.body.equals(fs.readFileSync(path.join(HEAVY, 'models', model)).subarray(100, 200)))
  },
  'the search index and the health check answer': async () => {
    const res = await ask('/search-index.json')
    assert.match(res.headers['content-type'], /^application\/json/)
    assert.ok(JSON.parse(res.body).t.length > 1000)
    assert.equal((await ask('/robots.txt', {}, 'HEAD')).status, 200)
  },
}

let failed = 0
await Promise.all(
  Object.entries(CHECKS).map(([name, check]) =>
    check().then(
      () => console.log(`ok   ${name}`),
      (error) => {
        failed++
        console.log(`FAIL ${name}\n     ${String(error.message).split('\n').slice(0, 6).join('\n     ')}`)
      },
    ),
  ),
)

/* A browser opens pages and leaves them again. Each request must be a GET to this server. */
const browser = await chromium.launch()
const VISITS = ['/', '/all-tools', '/merge-pdf', '/compress-image', '/mortgage-calculator', '/privacy', '/es/merge-pdf', '/no-such-page']
const talk = await Promise.all(
  VISITS.map(async (url) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    const problems = []
    let requests = 0
    context.on('request', (r) => {
      requests++
      const target = new URL(r.url())
      if (/^(blob|data):$/.test(target.protocol)) return
      if (target.origin !== BASE || r.method() !== 'GET') problems.push(`${r.method()} ${r.url()}`)
    })
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
    await page.goto(BASE + url, { waitUntil: 'load' })
    await page.mouse.wheel(0, 2000)
    await page.waitForTimeout(3000)
    await page.goto('about:blank')
    await page.waitForTimeout(500)
    await context.close()
    if (!requests) problems.push('no request was seen')
    return { url, problems }
  }),
)
await browser.close()
for (const { url, problems } of talk) {
  if (problems.length) failed++
  console.log(problems.length ? `FAIL ${url} talks to somebody or breaks\n     ${problems.join('\n     ')}` : `ok   ${url} asks only its own server`)
}
process.exit(failed ? 1 : 0)
