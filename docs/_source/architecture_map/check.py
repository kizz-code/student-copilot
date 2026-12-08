"""Headless check of docs/architecture-map.html (Edge or Chrome over the DevTools protocol, stdlib only).

    python docs/_source/architecture_map/check.py

Checks: no console errors while loading, touring and playing every flow; no arrow passes through a
box it does not start or end at; every flow step that should carry a packet finds its arrows; the
step card and the player never cover the active box. Saves screenshots to shots/.
"""
import base64
import io
import json
import os
import subprocess
import sys
import tempfile
import shutil
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'case_story'))
from check import BROWSERS, Cdp, console_errors  # noqa: E402  (same minimal DevTools client)

PAGE = os.path.abspath(os.path.join(HERE, '..', '..', 'architecture-map.html'))
SHOTS = os.path.join(HERE, 'shots')

THROUGH = r"""
(() => {
  const m = window.__map, out = [];
  const boxes = m.NODES.map(n => ({id: n.id, x: n.x + 3, y: n.y + 3, w: n.w - 6, h: n.h - 6}));
  for (const e of m.EDGES) {
    if (!e.path) { out.push(`arrow ${e.from}->${e.to} was not drawn`); continue; }
    const L = e.path.getTotalLength(), hit = new Set();
    for (let i = 1; i < 300; i++) {
      const p = e.path.getPointAtLength(L * i / 300);
      for (const b of boxes) if (b.id !== e.from && b.id !== e.to && p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h) hit.add(b.id);
    }
    if (hit.size) out.push(`arrow ${e.from}->${e.to} passes through ${[...hit].join(', ')}`);
  }
  return out;
})()
"""

LINKS = r"""
(() => {
  const m = window.__map, out = [], d = window.MAP;
  for (const f of d.FLOWS) f.steps.forEach((s, i) => {
    if (i === 0 || f.steps[i - 1].n === s.n) return;
    const l = m.linkFor(f.id, i);
    if (!l.chain) out.push(`${f.id} step ${i + 1} (${f.steps[i - 1].n} → ${s.n}): no arrow, the camera just moves`);
  });
  return out;
})()
"""

COVER = r"""
(() => {
  const m = window.__map, p = m.player(); if (!p || p.i < 0) return null;
  const f = window.MAP.FLOWS.find(x => x.id === document.querySelector('#flowSel').value);
  const n = m.NODES.find(x => x.id === f.steps[p.i].n);
  const r = n.g.querySelector('rect.box').getBoundingClientRect();
  const ex = document.getElementById('explain').getBoundingClientRect(), pl = document.getElementById('player').getBoundingClientRect();
  const stage = document.getElementById('stage').getBoundingClientRect();
  const over = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const probs = [];
  if (document.getElementById('explain').classList.contains('show') && over(r, ex)) probs.push('under the step card');
  if (over(r, pl)) probs.push('under the player');
  if (r.left < stage.left - 1 || r.right > stage.right + 1 || r.top < stage.top - 1 || r.bottom > stage.bottom + 1) probs.push('outside the map area');
  return {node: n.id, probs, k: m.view().k};
})()
"""


def shot(cdp, name):
    s = cdp.call('Page.captureScreenshot', format='jpeg', quality=75)
    open(os.path.join(SHOTS, name), 'wb').write(base64.b64decode(s['data']))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    browser = next((b for b in BROWSERS if os.path.exists(b)), None)
    if not browser:
        sys.exit('No Edge or Chrome found')
    os.makedirs(SHOTS, exist_ok=True)
    for f in os.listdir(SHOTS):
        os.remove(os.path.join(SHOTS, f))
    profile = tempfile.mkdtemp(prefix='archmap-check-')
    port = 9500 + os.getpid() % 300
    proc = subprocess.Popen([browser, '--headless=new', f'--remote-debugging-port={port}', f'--user-data-dir={profile}',
                             '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank'],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    problems, notes = [], []
    try:
        ws = None
        for _ in range(80):
            time.sleep(0.25)
            try:
                ws = next(t['webSocketDebuggerUrl'] for t in json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list', timeout=2)) if t['type'] == 'page')
                break
            except Exception:
                continue
        cdp = Cdp(ws)
        for d in ('Page', 'Runtime', 'Log'):
            cdp.call(f'{d}.enable')
        url = 'file:///' + PAGE.replace('\\', '/')
        for (w, h) in ((1366, 768), (1920, 1080)):
            tag = f'{w}x{h}'
            cdp.call('Emulation.setDeviceMetricsOverride', width=w, height=h, deviceScaleFactor=1, mobile=False)
            cdp.call('Emulation.setEmulatedMedia', features=[{'name': 'prefers-color-scheme', 'value': 'light'}])
            cdp.call('Page.navigate', url=url)
            cdp.wait_event('Page.loadEventFired')
            time.sleep(1.0)
            problems += [f'[{tag}] console on load: {e}' for e in console_errors(cdp)]
            shot(cdp, f'{tag}-00-overview.jpg')
            if w == 1366:
                problems += cdp.js(THROUGH)
                notes += cdp.js(LINKS)
                # three zoom levels on the roadmap lane
                for k, name in ((0.62, 'level2'), (1.1, 'level3')):
                    cdp.js(f'window.__map.zoomTo({k}, 1900, 1290)')
                    time.sleep(0.5)
                    shot(cdp, f'{tag}-01-{name}.jpg')
            flows = cdp.js('window.MAP.FLOWS.map(f => ({id: f.id, n: f.steps.length}))')
            for f in flows:
                if w == 1920 and f['id'] != 'roadmap':
                    continue
                cdp.js(f"window.__map.openFlow('{f['id']}', false)")
                time.sleep(0.8)
                for i in range(f['n']):
                    cdp.js(f'window.__map.go({i}, true)')
                    time.sleep(0.15)
                    c = cdp.js(COVER)
                    if c and c['probs']:
                        problems.append(f"[{tag}] {f['id']} step {i + 1}: {c['node']} is {', '.join(c['probs'])}")
                    if f['id'] in ('roadmap', 'quiz') or i == 0:
                        shot(cdp, f"{tag}-{f['id']}-{i + 1:02d}.jpg")
                problems += [f"[{tag}] console in flow {f['id']}: {e}" for e in console_errors(cdp)]
                cdp.js('window.__map.exitPlayer(false)')
            if w == 1366:
                cdp.js('window.__map.openTour()')
                for i in range(13):
                    cdp.js(f'window.__map.go({i}, true)')
                    if i in (0, 5, 9):
                        shot(cdp, f'{tag}-tour-{i + 1:02d}.jpg')
                cdp.js('window.__map.exitPlayer(false)')
                problems += [f'[{tag}] console in tour: {e}' for e in console_errors(cdp)]
                for tab in ('flags', 'data', 'legend'):
                    cdp.js(f"document.querySelector('[data-tab={tab}]').click()")
                    time.sleep(0.3)
                    shot(cdp, f'{tag}-tab-{tab}.jpg')
                cdp.js("document.documentElement.dataset.theme='dark'")
                cdp.js('window.__map.fitBox(window.__map.BOUNDS, 30)')
                time.sleep(0.4)
                shot(cdp, f'{tag}-dark.jpg')
                problems += [f'[{tag}] console in tabs/theme: {e}' for e in console_errors(cdp)]
    finally:
        proc.terminate()
        try:
            proc.wait(10)
        except subprocess.TimeoutExpired:
            proc.kill()
        shutil.rmtree(profile, ignore_errors=True)
    if notes:
        print('Steps without an arrow (camera moves, no packet):')
        for n in notes:
            print('  ·', n)
    if problems:
        print(f'\n{len(problems)} problem(s):')
        for p in problems:
            print(' -', p)
        sys.exit(1)
    print('All checks passed. Screenshots in', SHOTS)


if __name__ == '__main__':
    main()
