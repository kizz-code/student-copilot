"""Builds docs/case-story.html from the real record, the replayed link scores and template.html.

    npx tsx docs/_source/case_story/extract_scores.ts   # once, or after the record changes
    python docs/_source/case_story/build.py

Icons come from the repo's own lucide-react package; the Ollama logo is Simple Icons (CC0).
"""
import base64
import io
import json
import os
import re
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import data  # noqa: E402
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'docs', 'case-story.html')
LUCIDE = os.path.join(ROOT, 'node_modules', 'lucide-react', 'dist', 'esm', 'icons')
UI_ICONS = ['play', 'pause', 'skip-back', 'skip-forward', 'rotate-ccw', 'x', 'maximize', 'sun', 'moon', 'badge-check']

# The CSS Fundamentals block in the 1440x699 @2x screenshot of the live roadmap (03-roadmap-live.png).
SHOT_CROP = (832, 828, 2400, 1250)


def lucide(name):
    src = open(os.path.join(LUCIDE, f'{name}.js'), encoding='utf-8').read()
    body = src[src.index('__iconNode = ['):src.index('];')]
    parts = []
    for tag, attrs in re.findall(r'\[\s*"(\w+)",\s*\{(.*?)\}\s*\]', body, re.S):
        kv = {k: v for k, v in re.findall(r'(\w+):\s*"([^"]*)"', attrs) if k != 'key'}
        parts.append(f'<{tag} ' + ' '.join(f'{k}="{v}"' for k, v in kv.items()) + '/>')
    assert parts, name
    return ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
            'stroke-linejoin="round" aria-hidden="true">' + ''.join(parts) + '</svg>')


def ollama():
    svg = open(os.path.join(HERE, 'ollama.svg'), encoding='utf-8').read()
    path = re.search(r'<path d="([^"]+)"', svg).group(1)
    return f'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="{path}"/></svg>'


def screenshot():
    im = Image.open(os.path.join(HERE, 'shot-roadmap.png')).convert('RGB').crop(SHOT_CROP)
    im = im.resize((1280, round(1280 * im.height / im.width)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=82, optimize=True)
    return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode(), im.width / im.height, len(buf.getvalue())


def main():
    record = json.load(open(os.path.join(HERE, 'record-roadmap.json'), encoding='utf-8'))
    scores = json.load(open(os.path.join(HERE, 'scores.json'), encoding='utf-8'))
    d = data.build(record, scores)
    shot_uri, ratio, shot_bytes = screenshot()
    d['shot']['h'] = round(d['shot']['w'] / ratio)
    icons = {n['icon']: (ollama() if n['icon'] == '@ollama' else lucide(n['icon'])) for n in d['nodes']}
    icons.update({k: lucide(k) for k in UI_ICONS})
    d['icons'] = icons
    html = open(os.path.join(HERE, 'template.html'), encoding='utf-8').read()
    html = html.replace('/*__DATA__*/null', json.dumps(d, ensure_ascii=False)).replace('__SHOT__', shot_uri)
    assert '__DATA__' not in html and '__SHOT__' not in html
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(html)
    steps = sum(len(s['steps']) for s in d['stories'])
    print(f'wrote {OUT} ({len(html) // 1024} KB; screenshot {shot_bytes // 1024} KB; {len(d["nodes"])} cards; {steps} steps)')


if __name__ == '__main__':
    main()
