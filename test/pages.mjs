#!/usr/bin/env node
/**
 * Opens an even sample of the English pages of a running container with the page check of the site.
 * That check starts a server of its own on the port it gets. The container has the port already, so
 * the check opens the pages of the container.
 *
 *   node test/pages.mjs --port 8080 --site site --count 100
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const flag = (name) => args[args.indexOf(`--${name}`) + 1]
const port = flag('port')
const site = path.resolve(flag('site'))

const get = async (file) => (await fetch(`http://127.0.0.1:${port}/${file}`)).text()
const name = /[^/]*-0\.xml/.exec(await get('sitemap-index.xml'))?.[0]
if (!name) throw new Error('The sitemap index names no page list.')
const sitemap = await get(name)
const pages = [...sitemap.matchAll(/<loc>https?:\/\/[^/<]+(\/[^<]*)?<\/loc>/g)].map((m) => m[1] || '/').filter((p) => !/^\/[a-z]{2}(\/|$)/.test(p))
const step = Math.max(1, Math.floor(pages.length / Number(flag('count'))))
const sample = pages.filter((_, i) => i % step === 0)
if (sample.length < 10) throw new Error(`The sitemap has only ${pages.length} English pages.`)

const file = path.join(site, 'dist', name)
if (!fs.existsSync(file)) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, sitemap)
}
const run = spawnSync(process.execPath, ['scripts/smoke/pages.mjs', '--port', port, '--only', sample.join(','), '--concurrency', '4'], { cwd: site, stdio: 'inherit' })
process.exit(run.status ?? 1)
