#!/usr/bin/env node
/**
 * Uses the tools of a running container with the test harness of the site, over plain HTTP:
 *
 *   node test/tools.mjs --base http://192.168.1.10:8080 --site site --only merge-pdf,ocr-pdf
 *   node test/tools.mjs --base http://192.168.1.10:8080 --site site --shard 1/10
 *
 * A tool that fails is tried again on localhost, where the browser gives a page the rights of
 * https. A tool that fails only over plain HTTP must be in needs-https.json, and the README names it.
 * A tool that fails on localhost is tried on onthisdevice.com. When it works there, the image is at
 * fault. The harness only opens a tool that takes no file, so a hash or key tool passes here and still
 * needs https.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const flag = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined)
const base = new URL(flag('base')).origin
const site = path.resolve(flag('site'))
const known = JSON.parse(fs.readFileSync(new URL('./needs-https.json', import.meta.url), 'utf8'))

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'tools-'))
const index = path.join(temp, 'index.json')
const json = await (await fetch(`${base}/search-index.json`)).json()
fs.writeFileSync(index, JSON.stringify(json))

let slugs = flag('only')?.split(',') ?? json.t.map((row) => row[0])
if (flag('shard')) {
  const [part, parts] = flag('shard').split('/').map(Number)
  slugs = slugs.filter((_, i) => i % parts === part - 1)
}

function run(where, tools) {
  const report = path.join(temp, 'report.json')
  fs.rmSync(report, { force: true })
  spawnSync(
    process.execPath,
    ['scripts/smoke/run.mjs', '--base', where, '--index', index, '--only', tools.join(','), '--report', report, '--concurrency', '3'],
    { cwd: site, stdio: ['ignore', 'inherit', 'inherit'] },
  )
  return JSON.parse(fs.readFileSync(report, 'utf8'))
}

const failing = (results) => results.filter((r) => r.status === 'fail')
const again = (where, results) => (results.length ? failing(run(where, results.map((r) => r.slug))) : [])

const http = run(base, slugs)
const onHttp = failing(http)
const onLocalhost = again(base.replace(/\/\/[^:/]+/, '//localhost'), onHttp)
const onSite = again('https://onthisdevice.com', onLocalhost)
const without = (list, other) => list.filter((r) => !other.some((o) => o.slug === r.slug))

const needHttps = without(onHttp, onLocalhost)
const broken = without(onLocalhost, onSite)
const surprise = needHttps.filter((r) => !known.includes(r.slug))
const cured = http.filter((r) => r.status !== 'fail' && known.includes(r.slug))
console.log(`\n${http.length} tools used over plain HTTP, ${http.length - onHttp.length} work.`)
for (const r of needHttps) console.log(`NEEDS HTTPS ${r.slug}: ${r.problems[0]}`)
for (const r of onSite) console.log(`FAILS ON THE SITE TOO ${r.slug}: ${r.problems[0]}`)
for (const r of broken) console.log(`BROKEN IN THE IMAGE ${r.slug}: ${r.problems[0]}`)
for (const r of cured) console.log(`WORKS NOW ${r.slug}: take it out of needs-https.json`)
process.exit(surprise.length || broken.length ? 1 : 0)
