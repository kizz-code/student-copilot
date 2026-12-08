"""Headless check of docs/case-story.html (Edge or Chrome over the DevTools protocol, stdlib only).

    python docs/_source/case_story/check.py

Checks: no console errors while loading and playing every story; every story strictly left to right;
no card overlaps, no edge through a card, no crossing edges, no colliding labels; at 1366x768 and
1920x1080 every active card's text and every edge label is >= 11 px on screen, nothing active sits
under the header or player bar, and moving values stay readable and visible. Saves a screenshot of
every step to shots/<viewport>/.
"""
import base64
import json
import os
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
PAGE = os.path.abspath(os.path.join(HERE, '..', '..', 'case-story.html'))
SHOTS = os.path.join(HERE, 'shots')
BROWSERS = [
    r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
    r'C:\Program Files\Google\Chrome\Application\chrome.exe',
]
VIEWPORTS = [(1366, 768), (1920, 1080)]
MIN_PX = 11.0
SPEED = 2.5  # animations run 2.5x faster in the check; frames are still sampled


# ------------------------------------------------------------------ minimal WebSocket + CDP client
class Cdp:
    def __init__(self, ws_url):
        host_port, path = ws_url[len('ws://'):].split('/', 1)
        host, port = host_port.split(':')
        self.sock = socket.create_connection((host, int(port)), timeout=60)
        key = base64.b64encode(os.urandom(16)).decode()
        req = (f'GET /{path} HTTP/1.1\r\nHost: {host_port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
               f'Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n')
        self.sock.sendall(req.encode())
        resp = b''
        while b'\r\n\r\n' not in resp:
            resp += self.sock.recv(1)
        assert b' 101 ' in resp.split(b'\r\n')[0], resp
        self.buf = b''
        self.next_id = 0
        self.events = []

    def _recv_exact(self, n):
        while len(self.buf) < n:
            chunk = self.sock.recv(1 << 20)
            if not chunk:
                raise ConnectionError('browser closed the connection')
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def _recv_message(self):
        data = b''
        while True:
            b0, b1 = self._recv_exact(2)
            op, n = b0 & 0x0F, b1 & 0x7F
            if n == 126:
                n = struct.unpack('>H', self._recv_exact(2))[0]
            elif n == 127:
                n = struct.unpack('>Q', self._recv_exact(8))[0]
            payload = self._recv_exact(n)
            if op == 0x9:  # ping
                self._send(payload, 0xA)
                continue
            data += payload
            if b0 & 0x80:
                return json.loads(data.decode('utf-8'))

    def _send(self, payload, op=0x1):
        mask = os.urandom(4)
        n = len(payload)
        head = bytes([0x80 | op])
        if n < 126:
            head += bytes([0x80 | n])
        elif n < 65536:
            head += bytes([0x80 | 126]) + struct.pack('>H', n)
        else:
            head += bytes([0x80 | 127]) + struct.pack('>Q', n)
        self.sock.sendall(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(payload)))

    def call(self, method, **params):
        self.next_id += 1
        mid = self.next_id
        self._send(json.dumps({'id': mid, 'method': method, 'params': params}).encode())
        while True:
            msg = self._recv_message()
            if msg.get('id') == mid:
                if 'error' in msg:
                    raise RuntimeError(f'{method}: {msg["error"]}')
                return msg.get('result', {})
            if 'method' in msg:
                self.events.append(msg)

    def wait_event(self, name, timeout=30):
        end = time.time() + timeout
        while time.time() < end:
            for i, e in enumerate(self.events):
                if e['method'] == name:
                    return self.events.pop(i)
            self.events.append(self._recv_message())
        raise TimeoutError(name)

    def js(self, expr, await_promise=True):
        r = self.call('Runtime.evaluate', expression=expr, awaitPromise=await_promise, returnByValue=True)
        if 'exceptionDetails' in r:
            raise RuntimeError(json.dumps(r['exceptionDetails'])[:600])
        return r['result'].get('value')


def console_errors(cdp):
    errs = []
    for e in cdp.events:
        m, p = e['method'], e.get('params', {})
        if m == 'Runtime.exceptionThrown':
            errs.append(p['exceptionDetails'].get('exception', {}).get('description') or p['exceptionDetails'].get('text'))
        elif m == 'Runtime.consoleAPICalled' and p.get('type') in ('error', 'assert'):
            errs.append(' '.join(str(a.get('value', a.get('description'))) for a in p.get('args', [])))
        elif m == 'Log.entryAdded' and p['entry'].get('level') == 'error':
            errs.append(p['entry'].get('text'))
    cdp.events.clear()
    return errs


# ------------------------------------------------------------------ geometry (world coordinates)
def overlap(a, b, gap=0):
    return a['x'] < b['x'] + b['w'] + gap and b['x'] < a['x'] + a['w'] + gap and a['y'] < b['y'] + b['h'] + gap and b['y'] < a['y'] + a['h'] + gap


def seg_rect(p, q, r, inflate=0):
    """True if segment p-q passes through rectangle r (Liang-Barsky clip)."""
    x0, y0, x1, y1 = r['x'] - inflate, r['y'] - inflate, r['x'] + r['w'] + inflate, r['y'] + r['h'] + inflate
    dx, dy = q[0] - p[0], q[1] - p[1]
    t0, t1 = 0.0, 1.0
    for pp, qq in ((-dx, p[0] - x0), (dx, x1 - p[0]), (-dy, p[1] - y0), (dy, y1 - p[1])):
        if pp == 0:
            if qq < 0:
                return False
        else:
            t = qq / pp
            if pp < 0:
                t0 = max(t0, t)
            else:
                t1 = min(t1, t)
            if t0 > t1:
                return False
    return True


def segs_cross(a, b, c, d):
    """True if segments a-b and c-d share more than a common endpoint."""
    def orient(p, q, r):
        v = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
        return 0 if abs(v) < 1e-9 else (1 if v > 0 else -1)
    o1, o2, o3, o4 = orient(a, b, c), orient(a, b, d), orient(c, d, a), orient(c, d, b)
    if o1 == o2 == o3 == o4 == 0:  # collinear: measure the shared length
        if abs(b[0] - a[0]) >= abs(b[1] - a[1]):
            lo, hi = max(min(a[0], b[0]), min(c[0], d[0])), min(max(a[0], b[0]), max(c[0], d[0]))
        else:
            lo, hi = max(min(a[1], b[1]), min(c[1], d[1])), min(max(a[1], b[1]), max(c[1], d[1]))
        return hi - lo > 1e-6
    if {tuple(a), tuple(b)} & {tuple(c), tuple(d)}:
        return False
    return o1 != o2 and o3 != o4


def check_geometry(data, geo):
    problems = []
    cards = [dict(n, name=n['id']) for n in data['nodes']]
    s = data['shot']
    cards.append({'x': s['x'] - 6, 'y': s['y'] - 6, 'w': s['w'] + 12, 'h': s['h'] + 40, 'name': 'screenshot'})
    for i, a in enumerate(cards):
        for b in cards[i + 1:]:
            if overlap(a, b, 8):
                problems.append(f'cards overlap: {a["name"]} / {b["name"]}')
    segs = [(e['id'], e['points'][i], e['points'][i + 1]) for e in data['edges'] for i in range(len(e['points']) - 1)]
    for eid, p, q in segs:
        for c in cards:
            if seg_rect(p, q, c, 6):
                problems.append(f'edge {eid} passes through {c["name"]}')
    for i, (e1, a, b) in enumerate(segs):
        for e2, c, d in segs[i + 1:]:
            if e1 != e2 and segs_cross(a, b, c, d):
                problems.append(f'edges cross: {e1} / {e2}')
    stems = []
    for n in data['nodes']:
        y1, y2 = (n['y'] + n['h'], n['sy']) if n['above'] else (n['sy'], n['y'])
        stems.append((n['id'], {'x': n['sx'] - 2, 'y': y1, 'w': 4, 'h': y2 - y1}))
        for c in cards:
            if c['name'] != n['id'] and seg_rect((n['sx'], y1), (n['sx'], y2), c, 2):
                problems.append(f'stem of {n["id"]} passes through {c["name"]}')
    stations = [(n['id'], {'x': n['sx'] - 15, 'y': n['sy'] - 15, 'w': 30, 'h': 30}) for n in data['nodes']]
    labels = list(geo['labels'].items())
    for i, (a, ra) in enumerate(labels):
        for b, rb in labels[i + 1:]:
            if overlap(ra, rb, 4):
                problems.append(f'labels collide: {a} / {b}')
        for c in cards:
            if overlap(ra, c, 4):
                problems.append(f'label {a} touches card {c["name"]}')
        for nid, r in stems + stations:
            if overlap(ra, r, 4):
                problems.append(f'label {a} touches stem/station of {nid}')
        for eid, p, q in segs:
            if seg_rect(p, q, ra, 5):
                problems.append(f'label {a} sits on edge {eid}')
        for h in geo['heads']:
            if overlap(ra, h, 4):
                problems.append(f'label {a} touches a zone heading')
    for h in geo['heads']:
        for c in cards:
            if overlap(h, c, 6):
                problems.append(f'zone heading touches card {c["name"]}')
    return problems


def check_left_to_right(data):
    x = {n['id']: n['sx'] for n in data['nodes']}
    problems = []
    for s in data['stories']:
        prev = -1e9
        for k, st in enumerate(s['steps'], 1):
            if x[st['node']] < prev - 1:
                problems.append(f'{s["id"]} step {k} ({st["node"]}) is left of the step before it')
            prev = x[st['node']]
    return problems


MEASURE = r"""
(() => {
  const cs = window.__cs, a = cs.safeArea(), s = cs.view.s;
  const top = a.top - 14, bottom = a.bottom + 14;
  const st = cs.data.stories[cs.ui.story].steps[cs.ui.step];
  const ids = new Set([st.node, ...(st.also || [])]);
  for (const eid of st.chain || []) { const e = cs.data.edges.find((x) => x.id === eid); ids.add(e.from); ids.add(e.to); }
  const out = { problems: [], minPx: 99 };
  const inside = (r, what) => {
    if (r.top < top - 0.5 || r.bottom > bottom + 0.5 || r.left < -0.5 || r.right > innerWidth + 0.5)
      out.problems.push(`${what} is outside the visible area (${Math.round(r.left)},${Math.round(r.top)} to ${Math.round(r.right)},${Math.round(r.bottom)})`);
  };
  for (const id of ids) {
    const g = document.querySelector(`[data-node="${id}"]`);
    inside(g.querySelector('.card-bg').getBoundingClientRect(), `card ${id}`);
    for (const t of g.querySelectorAll('.ttl, .subt, .val')) {
      if (!t.textContent) continue;
      const px = parseFloat(getComputedStyle(t).fontSize) * s;
      out.minPx = Math.min(out.minPx, px);
      if (px < 11) out.problems.push(`card ${id} text "${t.textContent.slice(0, 30)}" is ${px.toFixed(1)} px`);
      if (t.scrollWidth > t.clientWidth + 1) out.problems.push(`card ${id} text "${t.textContent.slice(0, 30)}" overflows`);
    }
    const card = g.querySelector('.card');
    if (card.scrollHeight > card.clientHeight + 1) out.problems.push(`card ${id} content is taller than the card`);
  }
  for (const eid of st.chain || []) {
    const t = document.querySelector(`[data-label="${eid}"] text`);
    const px = parseFloat(getComputedStyle(t).fontSize) * s;
    out.minPx = Math.min(out.minPx, px);
    if (px < 11) out.problems.push(`edge label ${eid} is ${px.toFixed(1)} px`);
    inside(document.querySelector(`[data-label="${eid}"] rect`).getBoundingClientRect(), `edge label ${eid}`);
  }
  if (st.shot) inside(document.querySelector('#shot rect').getBoundingClientRect(), 'screenshot');
  const cap = document.querySelector('.caption');
  if (cap.scrollWidth > cap.clientWidth + 1) out.problems.push('caption overflows sideways');
  return out;
})()
"""


def main():
    browser = next((b for b in BROWSERS if os.path.exists(b)), None)
    if not browser:
        sys.exit('No Edge or Chrome found')
    profile = tempfile.mkdtemp(prefix='case-story-check-')
    port = 9400 + os.getpid() % 300
    proc = subprocess.Popen([browser, '--headless=new', f'--remote-debugging-port={port}', f'--user-data-dir={profile}',
                             '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
                             'about:blank'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    problems, notes = [], []
    try:
        ws = None
        for _ in range(80):
            time.sleep(0.25)
            try:
                tabs = json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list', timeout=2))
                ws = next(t['webSocketDebuggerUrl'] for t in tabs if t['type'] == 'page')
                break
            except Exception:
                continue
        if not ws:
            sys.exit('browser did not start')
        cdp = Cdp(ws)
        for d in ('Page', 'Runtime', 'Log'):
            cdp.call(f'{d}.enable')
        url = 'file:///' + PAGE.replace('\\', '/')
        for root, _, files in os.walk(SHOTS):  # clear old screenshots (keep the folders)
            for f in files:
                os.remove(os.path.join(root, f))
        geometry_done = False
        for w, h in VIEWPORTS:
            tag = f'{w}x{h}'
            os.makedirs(os.path.join(SHOTS, tag), exist_ok=True)
            cdp.call('Emulation.setDeviceMetricsOverride', width=w, height=h, deviceScaleFactor=1, mobile=False)
            cdp.call('Page.navigate', url=url)
            cdp.wait_event('Page.loadEventFired')
            time.sleep(0.6)
            problems += [f'[{tag}] console on load: {e}' for e in console_errors(cdp)]
            data = cdp.js('window.__cs.data')
            if not geometry_done:
                problems += check_geometry(data, cdp.js('window.__cs.geometry()'))
                problems += check_left_to_right(data)
                geometry_done = True
            shot = cdp.call('Page.captureScreenshot', format='jpeg', quality=72)
            open(os.path.join(SHOTS, tag, '00-overview.jpg'), 'wb').write(base64.b64decode(shot['data']))
            cdp.js(f'window.__cs.setSpeed({SPEED})')
            min_px = 99
            for si, story in enumerate(data['stories']):
                cdp.js(f'window.__cs.start({si})')
                for k in range(len(story['steps'])):
                    ok = cdp.js(f'window.__cs.goStep({k})')
                    if not ok:
                        problems.append(f'[{tag}] {story["id"]} step {k + 1} did not finish')
                    time.sleep(0.45 / SPEED)  # let the value pop settle before measuring
                    m = cdp.js(MEASURE)
                    min_px = min(min_px, m['minPx'])
                    problems += [f'[{tag}] {story["id"]} step {k + 1}: {p}' for p in m['problems']]
                    shot = cdp.call('Page.captureScreenshot', format='jpeg', quality=72)
                    name = f'{si + 1}-{story["id"]}-{k + 1:02d}.jpg'
                    open(os.path.join(SHOTS, tag, name), 'wb').write(base64.b64decode(shot['data']))
                problems += [f'[{tag}] console while playing {story["id"]}: {e}' for e in console_errors(cdp)]
                cdp.js('window.__cs.exit()')
            audit = cdp.js('({frames: window.__cs.audit.frames, minLabelPx: window.__cs.audit.minLabelPx, problems: window.__cs.audit.problems})')
            problems += [f'[{tag}] {p}' for p in audit['problems']]
            if audit['frames'] == 0:
                problems.append(f'[{tag}] no moving values were sampled')
            elif audit['minLabelPx'] < MIN_PX:
                problems.append(f'[{tag}] moving value text is {audit["minLabelPx"]} px')
            notes.append(f'{tag}: smallest active text {min_px:.1f} px; moving values {audit["minLabelPx"]:.0f} px over {audit["frames"]} frames')

        # the real player: start a story with its button, let it auto-advance, pause with Space
        cdp.call('Page.navigate', url=url)
        cdp.wait_event('Page.loadEventFired')
        time.sleep(0.5)
        cdp.js('window.__cs.setSpeed(6)')
        cdp.js("document.querySelectorAll('.story-btn')[2].click()")
        time.sleep(4)
        st = cdp.js('({story: __cs.ui.story, step: __cs.ui.step, playing: __cs.ui.playing, focus: document.activeElement.id})')
        if not (st['story'] == 2 and st['playing'] and st['focus'] == 'playBtn'):
            problems.append(f'player did not start as expected: {st}')
        if st['step'] < 1:
            problems.append(f'player did not auto-advance: {st}')
        for typ in ('keyDown', 'keyUp'):
            cdp.call('Input.dispatchKeyEvent', type=typ, key=' ', code='Space', windowsVirtualKeyCode=32, text=' ' if typ == 'keyDown' else '')
        time.sleep(0.5)
        st2 = cdp.js('({story: __cs.ui.story, step: __cs.ui.step, playing: __cs.ui.playing})')
        if st2['playing'] or st2['story'] != 2:
            problems.append(f'Space did not pause the story (and only that): {st2}')
        for typ in ('keyDown', 'keyUp'):
            cdp.call('Input.dispatchKeyEvent', type=typ, key='ArrowRight', code='ArrowRight', windowsVirtualKeyCode=39)
        time.sleep(1.5)
        st3 = cdp.js('__cs.ui.step')
        if st3 != st2['step'] + 1:
            problems.append(f'Right arrow did not step forward: {st2["step"]} -> {st3}')
        problems += [f'console during player test: {e}' for e in console_errors(cdp)]

        # day theme and reduced motion: same page, no flights or packets, values still arrive
        cdp.call('Emulation.setDeviceMetricsOverride', width=1366, height=768, deviceScaleFactor=1, mobile=False)
        cdp.call('Emulation.setEmulatedMedia', features=[{'name': 'prefers-reduced-motion', 'value': 'reduce'}])
        cdp.call('Page.navigate', url=url)
        cdp.wait_event('Page.loadEventFired')
        time.sleep(0.5)
        cdp.js("document.documentElement.dataset.theme = 'light'")
        cdp.js('window.__cs.start(0)')
        n_main = len(cdp.js('window.__cs.data.stories[0].steps'))
        for k in range(n_main):
            cdp.js(f'window.__cs.goStep({k})')
            if cdp.js("document.querySelectorAll('.pk-label, .packet circle').length"):
                problems.append(f'reduced motion: a packet was drawn on main step {k + 1}')
        last = cdp.js("document.querySelector('[data-node=studies] .val').textContent")
        if not last:
            problems.append('reduced motion: the last value did not appear')
        for k in (8, 14):
            cdp.js(f'window.__cs.goStep({k})')
            time.sleep(0.4)
            shot = cdp.call('Page.captureScreenshot', format='jpeg', quality=72)
            open(os.path.join(SHOTS, f'day-reduced-motion-main-{k + 1:02d}.jpg'), 'wb').write(base64.b64decode(shot['data']))
        problems += [f'console in day theme / reduced motion: {e}' for e in console_errors(cdp)]
    finally:
        proc.terminate()
        try:
            proc.wait(10)
        except subprocess.TimeoutExpired:
            proc.kill()
        shutil.rmtree(profile, ignore_errors=True)

    for n in notes:
        print(n)
    if problems:
        print(f'\n{len(problems)} problem(s):')
        for p in problems:
            print(' -', p)
        sys.exit(1)
    print('All checks passed. Screenshots in', SHOTS)


if __name__ == '__main__':
    main()
