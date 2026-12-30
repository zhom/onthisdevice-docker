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
const base = `http://127.0.0.1:${port}`
const site = path.resolve(flag('site'))

const get = async (file) => (await fetch(`${base}/${file}`)).text()
const lists = [...(await get('sitemap-index.xml')).matchAll(/<loc>[^<]*\/([^/<]+\.xml)<\/loc>/g)].map((m) => m[1])
const maps = await Promise.all(lists.map(async (name) => ({ name, xml: await get(name) })))
const pages = maps
  .flatMap(({ xml }) => [...xml.matchAll(/<loc>https?:\/\/[^/<]+(\/[^<]*)?<\/loc>/g)])
  .map((m) => m[1] || '/')
  .filter((p) => !/^\/[a-z]{2}(\/|$)/.test(p))
const step = Math.max(1, Math.floor(pages.length / Number(flag('count'))))
const sample = pages.filter((_, i) => i % step === 0)
if (sample.length < 10) throw new Error(`The sitemap has only ${pages.length} English pages.`)

// The check of the site reads its page list from dist/.
const dist = path.join(site, 'dist')
fs.mkdirSync(dist, { recursive: true })
for (const { name, xml } of maps) if (!fs.existsSync(path.join(dist, name))) fs.writeFileSync(path.join(dist, name), xml)
const run = spawnSync(process.execPath, ['scripts/smoke/pages.mjs', '--port', port, '--only', sample.join(','), '--concurrency', '4'], { cwd: site, stdio: 'inherit' })
process.exit(run.status ?? 1)
