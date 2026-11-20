#!/usr/bin/env node
// Guinea Pig Trench — game registry audit (Task 2.1)
// Loads js/games.js in a stubbed DOM, resolves every entry's src,
// and reports hosted / unhosted / broken. Run from repo root:
//   node tools/audit-games.js [--remote]
// --remote also HEAD-checks ../ paths against the org-root Pages site
// and any absolute http(s) srcs.
// Exit code: 0 = no broken hosted paths, 1 = broken paths found.

const fs = require('fs')
const path = require('path')
const vm = require('vm')

const ROOT = path.resolve(__dirname, '..')
const ORG_PAGES = 'https://guinea-pig-trench.github.io/'
const REMOTE = process.argv.includes('--remote')

// ── Load GAMES from js/games.js with a minimal DOM stub ──
const src = fs.readFileSync(path.join(ROOT, 'js', 'games.js'), 'utf8')
const noop = () => {}
const elStub = () => ({
  addEventListener: noop, querySelector: () => null, querySelectorAll: () => [],
  style: {}, dataset: {}, appendChild: noop, innerHTML: '', textContent: '',
})
const sandbox = {
  console,
  setTimeout: (fn) => 0, // don't run deferred init in audit
  setInterval: noop,
  document: {
    getElementById: () => null,
    createElement: elStub,
    addEventListener: noop,
    querySelectorAll: () => [],
    body: null,
  },
  window: {},
  requestAnimationFrame: noop,
  performance: { now: () => 0 },
}
sandbox.window = sandbox
vm.createContext(sandbox)
vm.runInContext(src + '\n;globalThis.__GAMES = GAMES;', sandbox, { filename: 'games.js' })
const GAMES = sandbox.__GAMES

function classify(game) {
  const s = game.src
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(s)) {
    return { status: 'unhosted', reason: 'localhost-only URL' }
  }
  if (/^https?:\/\//i.test(s)) {
    return { status: 'remote', reason: 'absolute URL (needs --remote check)' }
  }
  if (!s.endsWith('.html')) {
    return { status: 'unhosted', reason: 'not an HTML page: ' + s }
  }
  if (s.startsWith('../')) {
    // Escapes the portal repo — only valid if hosted on the org-root Pages site
    return { status: 'org-root', reason: 'outside portal repo: ' + s }
  }
  const abs = path.resolve(ROOT, s)
  if (!abs.startsWith(ROOT)) {
    return { status: 'unhosted', reason: 'path escapes repo: ' + s }
  }
  if (fs.existsSync(abs)) return { status: 'hosted', reason: 'file exists' }
  return { status: 'broken', reason: 'file missing: ' + s }
}

async function headOk(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(10000) })
    return res.ok
  } catch { return false }
}

async function main() {
  const rows = []
  for (const g of GAMES) {
    const c = classify(g)
    if (REMOTE && c.status === 'org-root') {
      const url = ORG_PAGES + g.src.replace(/^\.\.\//, '')
      c.status = (await headOk(url)) ? 'hosted' : 'unhosted'
      c.reason = (c.status === 'hosted' ? 'live at ' : 'not live at ') + url
    }
    if (REMOTE && c.status === 'remote') {
      c.status = (await headOk(g.src)) ? 'hosted' : 'unhosted'
      c.reason = (c.status === 'hosted' ? 'live at ' : 'not live at ') + g.src
    }
    rows.push({ id: g.id, src: g.src, ...c })
  }
  const count = s => rows.filter(r => r.status === s).length
  const report = {
    total: rows.length,
    hosted: count('hosted'),
    unhosted: count('unhosted'),
    broken: count('broken'),
    unchecked_remote: count('remote') + count('org-root'),
    rows,
  }
  console.log(JSON.stringify(report, null, 2))
  process.exit(report.broken > 0 ? 1 : 0)
}
main()
