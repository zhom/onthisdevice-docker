/** Writes the nginx server from the site's _headers and _redirects (Cloudflare static assets syntax). */

const quote = (text) => {
  if (/[$\n]/.test(text)) throw new Error(`_headers: nginx cannot hold this value: ${text}`)
  return `"${text.replace(/[\\"]/g, '\\$&')}"`
}
const escape = (text) => text.replace(/[.+?^${}()|[\]\\]/g, '\\$&')

function parseHeaders(text) {
  const rules = []
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) {
      const pattern = line.trim()
      if (!pattern.startsWith('/')) throw new Error(`_headers: unknown rule ${pattern}`)
      const source = escape(pattern).replace(/\*/g, '.*').replace(/:[a-z]+/g, '[^/]+')
      rules.push({ pattern, source: `^${source}$`, set: [] })
      continue
    }
    const at = line.indexOf(':')
    if (!rules.length || at < 0 || line.trim().startsWith('!')) throw new Error(`_headers: unknown line ${line.trim()}`)
    rules.at(-1).set.push([line.slice(0, at).trim(), line.slice(at + 1).trim()])
  }
  return rules
}

/**
 * `upgrade-insecure-requests` makes the browser load each file of a page over https, so a page at
 * http://192.168.1.10:8080 would stay empty. All addresses in the pages are relative, so the
 * directive does nothing for a copy behind https.
 */
const forPlainHttp = (name, value) =>
  name.toLowerCase() === 'content-security-policy' ? value.replace(/;?\s*upgrade-insecure-requests\s*/, '').trim() : value

/** What the host of onthisdevice.com sends for a file that no rule names. */
const DEFAULT_CACHE = 'public, max-age=0, must-revalidate'

function headerBlocks(rules, files) {
  const byName = new Map()
  for (const rule of rules) {
    for (const [name, value] of rule.set) {
      const key = name.toLowerCase()
      if (!byName.has(key)) byName.set(key, { name, rules: [] })
      byName.get(key).rules.push({ ...rule, value: forPlainHttp(name, value) })
    }
  }
  const maps = []
  const adds = []
  for (const [key, { name, rules: list }] of byName) {
    // The host joins the values of two rules that match one path. A map takes the first.
    const tests = list.map((r) => new RegExp(r.source))
    const twice = files.find((f) => tests.filter((t) => t.test(`/${f.replace(/\/?index\.html$/, '')}`)).length > 1)
    if (twice) throw new Error(`_headers: two rules set ${name} for /${twice}. Teach site-conf.mjs to join them.`)
    const variable = `$header_${key.replace(/-/g, '_')}`
    const fallback = key === 'cache-control' ? DEFAULT_CACHE : ''
    maps.push(
      `map $asked_path ${variable} {\n  default ${quote(fallback)};\n` +
        list.map((r) => (r.pattern === '/*' ? `  ~. ${quote(r.value)};\n` : `  "~${r.source.replace(/"/g, '\\"')}" ${quote(r.value)};\n`)).join('') +
        '}',
    )
    if (key === 'cache-control') {
      // A missing file can exist after the next update.
      maps.push(`map $status $cache_control {\n  default ${variable};\n  404 "no-store";\n}`)
      adds.push('  add_header Cache-Control $cache_control always;')
    } else adds.push(`  add_header ${name} ${variable} always;`)
  }
  return { maps, adds }
}

/** An address becomes a location of its own. A pattern becomes a rewrite rule, tried before all locations. */
function redirectRules(text) {
  const exact = []
  const patterns = []
  for (const line of text.split('\n').map((l) => l.trim())) {
    if (!line || line.startsWith('#')) continue
    const [from, to, status = '302'] = line.split(/\s+/)
    const kind = { 301: 'permanent', 302: 'redirect' }[status]
    if (!from.startsWith('/') || !to.startsWith('/') || !kind || /["$;{}]/.test(from + to)) throw new Error(`_redirects: unknown rule ${line}`)
    if (/[*:]/.test(from)) {
      const source = escape(from).replace(/\*/g, '(.*)').replace(/:[a-z]+/g, '[^/]+')
      patterns.push(`  rewrite "^${source}$" ${to.replace(':splat', '$1')} ${kind};`)
    } else {
      const query = to.includes('#') ? '' : '$is_args$args'
      exact.push(`  location = ${from} {\n    return ${status} ${to}${query};\n  }`)
    }
  }
  return { exact, patterns }
}

/** The host sends the nearest 404.html: /es/404.html for a wrong address under /es/. */
function missingPages(files) {
  const languages = files.map((f) => /^([a-z-]+)\/404\.html$/i.exec(f)?.[1]).filter(Boolean)
  const rule = languages.length ? `  "~^/(?<language>${languages.join('|')})(/|$)" /$language/404.html;\n` : ''
  return `map $asked_path $missing_page {\n  default /404.html;\n${rule}}`
}

export function siteConf({ headers, redirects, files }) {
  const { maps, adds } = headerBlocks(parseHeaders(headers), files)
  const { exact, patterns } = redirectRules(redirects)
  return `${[...maps, missingPages(files)].join('\n\n')}

server {
  listen 8080;
  root /srv/site;
  absolute_redirect off;
  gzip_static always;
  gunzip on;
  gzip_vary on;

${adds.join('\n')}

${patterns.join('\n')}

${exact.join('\n\n')}

  error_page 404 @missing;

  location = / {
    rewrite ^ /index.html break;
  }

  location = /index.html {
    return 307 /$is_args$args;
  }

  # /merge-pdf/ and /merge-pdf/index.html go to /merge-pdf.
  location ~ ^(?<page>/.+)/(index\\.html)?$ {
    if (-f $document_root$page/index.html.gz) {
      return 307 $page$is_args$args;
    }
    return 404;
  }

  location / {
    if (-f $document_root$uri/index.html.gz) {
      rewrite ^(.*)$ $1/index.html break;
    }
    if (-f $document_root$uri.html.gz) {
      rewrite ^(.*)$ $1.html break;
    }
  }

  location @missing {
    rewrite ^ $missing_page break;
  }
}
`
}
