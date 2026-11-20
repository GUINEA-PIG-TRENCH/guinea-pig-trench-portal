// Smoke test: load the patched games.js in a stub DOM and verify
// 1) registry counts, 2) unhosted cards get empty data-src + UNHOSTED badge,
// 3) launchGame refuses unhosted/localhost and accepts hosted paths.
const fs = require('fs'), vm = require('vm'), path = require('path')
const ROOT = path.resolve(__dirname, '..')
const src = fs.readFileSync(path.join(ROOT, 'js/games.js'), 'utf8')

function el() {
  return {
    style: {}, dataset: {}, children: [],
    addEventListener() {}, appendChild(c) { this.children.push(c) },
    querySelector: () => null, querySelectorAll: () => [],
    set innerHTML(v) { this._html = v }, get innerHTML() { return this._html || '' },
    textContent: '',
  }
}
const grid = el()
const viewer = el()
const frame = el()
const byId = { 'game-grid': grid, 'game-viewer': viewer, 'game-frame': frame }
const sandbox = {
  console,
  setTimeout: (fn, ms) => { if (ms === 100) fn(); return 0 }, // run initGameSearch (no-op w/o input)
  clearTimeout: () => {},
  setInterval: () => 0,
  requestAnimationFrame: () => 0,
  document: {
    getElementById: id => byId[id] || null,
    createElement: () => el(),
    addEventListener() {},
    querySelectorAll: () => [],
    body: el(),
  },
}
sandbox.window = sandbox
vm.createContext(sandbox)
vm.runInContext(src + '\n;globalThis.__G = GAMES; globalThis.__hosted = isGameHosted; globalThis.__launch = launchGame;', sandbox)
const G = sandbox.__G, hosted = sandbox.__hosted, launch = sandbox.__launch

let fail = 0
const check = (name, ok) => { console.log((ok ? 'PASS' : 'FAIL') + '  ' + name); if (!ok) fail++ }

check('registry has 53 entries', G.length === 53)
check('46 hosted / 7 unhosted', G.filter(hosted).length === 46 && G.filter(g => !hosted(g)).length === 7)

sandbox.renderGameGrid()
const html = grid.innerHTML
const emptySrc = (html.match(/data-src=""/g) || []).length
const badges = (html.match(/>UNHOSTED</g) || []).length
check('14 empty data-src attrs (7 cards + 7 iframes, no hover requests)', emptySrc === 14)
check('7 UNHOSTED status badges rendered', badges === 7)
check('46 PLAY NOW badges rendered', (html.match(/PLAY NOW/g) || []).length === 46)
check('no ../ path leaks into any data-src', !/data-src="\.\.\//.test(html))
check('no localhost leaks into any data-src', !/data-src="http:\/\/localhost/.test(html))

// launch guards
frame.src = 'UNSET'
launch('../XENO_OCEAN_v4.html', 'xeno-ocean-v4')
check('launch refuses unhosted ../ path', frame.src === 'UNSET')
launch('http://localhost:8080/MECHA_PREVIEW_3D.html', 'mecha-3d-view')
check('launch refuses localhost', frame.src === 'UNSET')
launch('../MAZE_ARCHITECT.py', 'labyrinth-v3')
check('launch refuses non-HTML', frame.src === 'UNSET')
launch('games/the_field.html', 'the-field')
check('launch accepts hosted game', frame.src === 'games/the_field.html')
frame.src = 'UNSET'
launch('games/evasion_hunter.html', 'evasion-hunter') // konami egg, not in registry
check('konami easter egg still launches (file exists)', frame.src === 'games/evasion_hunter.html')
check('evasion_hunter.html exists on disk', fs.existsSync(path.join(ROOT, 'games/evasion_hunter.html')))

process.exit(fail ? 1 : 0)
