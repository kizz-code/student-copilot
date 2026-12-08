"""Builds docs/architecture-map.html from data.js, engine.js, style.css and shell.html.

    python docs/_source/architecture_map/build.py

Before writing, it checks every [file, line, name] reference in data.js against the source
(the file exists, the line exists, and the name appears within a few lines of it), and that
boxes do not overlap and sit inside their zones.
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'docs', 'architecture-map.html')
LINE_H = 15  # must match engine.js nodeHeight()


def read(name):
    return open(os.path.join(HERE, name), encoding='utf-8').read()


def load_map():
    js = ("const vm=require('vm');const ctx={window:{}};"
          "vm.runInNewContext(require('fs').readFileSync(process.argv[1],'utf8'),ctx);"
          "process.stdout.write(JSON.stringify(ctx.window.MAP));")
    out = subprocess.run(['node', '-e', js, os.path.join(HERE, 'data.js')], capture_output=True, text=True, encoding='utf-8')
    if out.returncode:
        sys.exit(out.stderr)
    return json.loads(out.stdout)


def node_h(n):
    return max(n.get('minH', 0), 30 + (16 if n.get('sub') else 0) + len(n.get('lines') or []) * LINE_H + 10)


def check_ref(ref, where, problems):
    path, line, name = (list(ref) + ['', ''])[:3]
    full = os.path.join(ROOT, path)
    if not os.path.isfile(full):
        problems.append(f'{where}: missing file {path}')
        return
    lines = open(full, encoding='utf-8', errors='replace').read().split('\n')
    if not line or line > len(lines):
        problems.append(f'{where}: {path} has {len(lines)} lines, not {line}')
        return
    if name:
        window = '\n'.join(lines[max(0, line - 3): line + 8])
        if name not in window:
            hits = [i + 1 for i, t in enumerate(lines) if name in t][:4]
            problems.append(f'{where}: "{name}" not near {path}:{line} (found at {hits})')


def main():
    m = load_map()
    problems = []
    nodes = m['NODES']
    ids = {n['id'] for n in nodes}
    zones = {z['id']: z for z in m['ZONES']}
    for n in nodes:
        for ref in (n.get('d') or {}).get('files', []):
            check_ref(ref, n['id'], problems)
        z, h = zones.get(n['zone']), node_h(n)
        if not z:
            problems.append(f'{n["id"]}: unknown zone {n["zone"]}')
        elif not (z['x'] <= n['x'] and n['x'] + n['w'] <= z['x'] + z['w'] and z['y'] + 75 <= n['y'] and n['y'] + h <= z['y'] + z['h']):
            problems.append(f'{n["id"]}: not inside zone {z["id"]}')
    for f in m['FLAGS']:
        for ref in f.get('refs', []):
            check_ref(ref, 'flag ' + f['id'], problems)
        problems += [f'flag {f["id"]}: unknown node {x}' for x in f.get('nodes', []) if x not in ids]
    for i, a in enumerate(nodes):
        for b in nodes[i + 1:]:
            ah, bh = node_h(a), node_h(b)
            if a['x'] < b['x'] + b['w'] + 16 and b['x'] < a['x'] + a['w'] + 16 and a['y'] < b['y'] + bh + 16 and b['y'] < a['y'] + ah + 16:
                problems.append(f'boxes too close or overlapping: {a["id"]} / {b["id"]}')
    flow_ids = {f['id'] for f in m['FLOWS']}
    for e in m['EDGES']:
        problems += [f'edge {e["from"]}->{e["to"]}: unknown node {e[k]}' for k in ('from', 'to') if e[k] not in ids]
        problems += [f'edge {e["from"]}->{e["to"]}: unknown flow {x}' for x in e['flows'] if x not in flow_ids]
    for f in m['FLOWS']:
        problems += [f'flow {f["id"]}: unknown node {s["n"]}' for s in f['steps'] if s['n'] not in ids]
    for t in m['TOUR']:
        problems += [f'tour {t["title"]}: unknown node {x}' for x in t.get('nodes', []) if x not in ids]
    if problems:
        print('\n'.join(problems))
        sys.exit(f'{len(problems)} problem(s); page not written')
    html = read('shell.html')
    for key, val in (('CSS', read('style.css')), ('DATA', read('data.js')), ('ENGINE', read('engine.js'))):
        assert f'/*__{key}__*/' in html
        html = html.replace(f'/*__{key}__*/', val)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write(html)
    steps = sum(len(f['steps']) for f in m['FLOWS'])
    refs = sum(len((n.get('d') or {}).get('files', [])) for n in nodes) + sum(len(f.get('refs', [])) for f in m['FLAGS'])
    print(f'wrote {OUT} ({len(html) // 1024} KB): {len(nodes)} boxes, {len(m["EDGES"])} arrows, '
          f'{len(m["FLOWS"])} flows / {steps} steps, {len(m["FLAGS"])} flags, {refs} source links checked')


if __name__ == '__main__':
    main()
