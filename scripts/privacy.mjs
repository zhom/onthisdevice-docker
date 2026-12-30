/** Checks that a page of this image can talk only to the server it came from. */

const COUNTER = /<script\b[^>]*\bdata-page-count\b[^>]*>\s*<\/script>/g

/** Removes the page view counter of onthisdevice.com and returns the paths of its script. */
export function removeCounter(html) {
  const removed = []
  const out = html.replace(COUNTER, (tag) => {
    const src = /\bsrc=["']?(\/[^"'\s>]+)/.exec(tag)?.[1]
    if (src) removed.push(src)
    return ''
  })
  return { html: out, removed }
}

/** The Content-Security-Policy must keep every connection on the own server. */
export function checkPolicy(headers) {
  const policy = /^\s+Content-Security-Policy:\s*(.+)$/m.exec(headers)?.[1]
  if (!policy) return ['_headers: no Content-Security-Policy']
  const rules = new Map(policy.split(';').map((rule) => {
    const [name, ...values] = rule.trim().split(/\s+/)
    return [name, values]
  }))
  const problems = []
  if (!rules.has('connect-src')) problems.push('_headers: the policy has no connect-src')
  for (const [name, values] of rules) {
    for (const value of values) {
      if (!/^('[a-z-]+'|blob:|data:)$/.test(value)) problems.push(`_headers: ${name} allows ${value}`)
    }
  }
  return problems
}

const LOADS = /<(?:script|img|iframe|source|video|audio|embed|object|form)\b[^>]*?\b(?:src|data|action)=["']?((?:https?:)?\/\/[^"'\s>]+)/g
const LINKS = /<link\b[^>]*\brel=["']?(?:stylesheet|preload|modulepreload|preconnect|dns-prefetch|prefetch|icon|manifest)\b[^>]*>/g

/** Pages must load no file from another host, and no code may send a beacon. */
export function checkText(file, text) {
  const problems = []
  if (/\bsendBeacon\b\s*[(?]/.test(text)) problems.push(`${file}: calls sendBeacon`)
  if (!file.endsWith('.html')) return problems
  for (const [, url] of text.matchAll(LOADS)) problems.push(`${file}: loads ${url}`)
  for (const [tag] of text.matchAll(LINKS)) {
    const url = /\bhref=["']?((?:https?:)?\/\/[^"'\s>]+)/.exec(tag)?.[1]
    if (url) problems.push(`${file}: loads ${url}`)
  }
  return problems
}
