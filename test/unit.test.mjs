import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkPage, checkPolicy } from '../scripts/privacy.mjs'
import { siteConf } from '../scripts/site-conf.mjs'

const policy = (rules) => `/*\n  Content-Security-Policy: ${rules}\n`

test('a policy that names another host stops the build', () => {
  assert.deepEqual(checkPolicy(policy("default-src 'self'; connect-src 'self' blob: data:; upgrade-insecure-requests")), [])
  assert.equal(checkPolicy(policy("connect-src 'self' https://example.com")).length, 1)
  assert.equal(checkPolicy(policy("default-src 'self'")).length, 1)
  assert.equal(checkPolicy('/*\n  X-Frame-Options: DENY\n').length, 1)
})

test('a page that loads a file from another host stops the build', () => {
  assert.equal(checkPage('a.html', '<script async src="https://example.com/a.js"></script>').length, 1)
  assert.equal(checkPage('a.html', '<link rel="stylesheet" href="//example.com/a.css">').length, 1)
  assert.deepEqual(checkPage('a.html', '<link rel="canonical" href="https://onthisdevice.com/a"><a href="https://example.com">x</a><img src="/a.png">'), [])
})

test('the server configuration keeps the headers and redirects of the site', () => {
  const conf = siteConf({
    headers: `${policy("connect-src 'self'; upgrade-insecure-requests")}/a/*\n  Cache-Control: public, max-age=60\n/:language/menu\n  X-Robots-Tag: noindex\n`,
    redirects: '# note\n/tools/*  /:splat  301\n/:language/docs /llms.txt 302\n/faq /#questions 301\n/docs /llms.txt\n',
    files: ['index.html', 'a/b.js', '404.html', 'es/404.html', 'zh/404.html'],
  })
  assert.match(conf, /"connect-src 'self'"/)
  assert.doesNotMatch(conf, /upgrade-insecure-requests/)
  assert.match(conf, /"~\^\/a\/\.\*\$" "public, max-age=60";/)
  assert.match(conf, /"~\^\/\[\^\/\]\+\/menu\$" "noindex";/)
  assert.match(conf, /rewrite "\^\/tools\/\(\.\*\)\$" \/\$1 permanent;/)
  assert.match(conf, /rewrite "\^\/\[\^\/\]\+\/docs\$" \/llms\.txt redirect;/)
  assert.match(conf, /location = \/faq \{\n    return 301 \/#questions;/)
  assert.match(conf, /location = \/docs \{\n    return 302 \/llms\.txt\$is_args\$args;/)
  assert.match(conf, /\(\?<language>es\|zh\)/)
})

test('two rules for one header of one file stop the build', () => {
  const headers = '/a/*\n  Cache-Control: no-cache\n/a/b.js\n  Cache-Control: no-store\n'
  assert.throws(() => siteConf({ headers, redirects: '', files: ['a/b.js'] }), /two rules set Cache-Control/)
})
