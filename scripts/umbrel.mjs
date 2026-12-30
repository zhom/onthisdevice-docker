#!/usr/bin/env node
/**
 * Points the Umbrel app at a published image. Umbrel offers an update when the version changes.
 *
 *   node scripts/umbrel.mjs 2027.1.4 sha256:<digest>
 */
import fs from 'node:fs'

const [version, digest] = process.argv.slice(2)
if (!/^\d{4}\.\d{1,2}\.\d{1,2}$/.test(version ?? '') || !/^sha256:[0-9a-f]{64}$/.test(digest ?? '')) {
  console.error('Usage: node scripts/umbrel.mjs 2027.1.4 sha256:<digest>')
  process.exit(1)
}
function edit(file, pattern, text) {
  const old = fs.readFileSync(file, 'utf8')
  if (!pattern.test(old)) throw new Error(`${file}: no line matches ${pattern}`)
  fs.writeFileSync(file, old.replace(pattern, text))
}
edit('onthisdevice-tools/umbrel-app.yml', /^version: .*$/m, `version: "${version}"`)
edit('onthisdevice-tools/docker-compose.yml', /^( +image: ghcr\.io\/zhom\/onthisdevice):.*$/m, `$1:${version}@${digest}`)
