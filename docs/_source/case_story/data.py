"""Zones, cards, edges and stories for docs/case-story.html.

Every number shown on the page is computed here from the real record, never typed in:

- record-roadmap.json  The roadmap generated live on 24 Oct 2026 23:40 UTC by the free local AI
                       (Ollama, qwen2.5:3b, laptop GTX 1650). Same row as the preview database's
                       Roadmap cmvn1k55o0004cwy05p97decg, exported from the API (GET /api/roadmaps/:id).
- scores.json          The project's own link matching replayed on that record by extract_scores.ts
                       (it also confirms the replayed picks equal the stored links).
- GENERATION_SECONDS   The one value not stored in the record: the wall-clock time of that request,
                       printed by the run that created it ("generated in 40.0s", session log, 25 Oct 2026).
- TESTS                The API suite re-run on 25 Oct 2026: 12 files, 128 tests, all passing.
- TIMINGS              Live runs with the same model on the same laptop (README, "AI provider").

The student as a person is our framing (the account is a test account); the page says so.
"""
import re

GENERATION_SECONDS = 40.0
TESTS = {'files': 12, 'tests': 128, 'date': '25 Oct 2026'}
TIMINGS = {'roadmap': '35–40 s', 'ideas': '18 s', 'quiz': 'about 34 s'}

# World geometry: one metro line at y = Y; cards alternate above and below it.
Y = 440
CARD_W, CARD_H = 256, 158
STEM = 64           # gap between the line and the nearest card edge
STEP = 240          # station spacing inside a zone
ZONE_GAP = 84       # extra spacing where one zone meets the next
SHOT_W = 640


def build(record, scores):
    phases = record['phases']
    topics = [t for p in phases for t in p['topics']]
    hours = sum(t['estimatedHours'] for t in topics)
    capacity = record['weeklyHours'] * record['totalWeeks']
    subtopics = sum(len(t['subtopics']) for t in topics)
    links = [r for t in topics for r in t['resources']]
    assert all(r['curated'] for r in links), 'every link in this record comes from the checked list'
    milestones = sum(1 for p in phases if p.get('milestoneTitle'))
    m = re.search(r'from ([\d.]+) to ([\d.]+) weeks', ' '.join(record['adjustments']))
    ai_weeks, target_weeks = m.group(1), m.group(2)
    phase_weeks = [p['durationWeeks'] for p in phases]
    inputs = record['inputs']
    template = scores['webTemplate']
    css_t = next(t for t in template if t[0] == 'CSS')
    css = next(t for t in topics if t['title'] == 'CSS Fundamentals')
    css_scores = next(t for t in scores['topics'] if t['title'] == 'CSS Fundamentals')
    assert css_scores['matchesStored']
    sc = {s['title']: s['score'] for s in css_scores['scored']}
    kept = [r['title'] for r in css['resources']]
    cut = [s for s in css_scores['scored'] if s['url'] not in css_scores['picked']]
    curated_total = scores['curatedTotal']
    area = scores['detectedAreas'][0]['label']
    model = record['aiModel']
    short = {'web.dev: Learn CSS': 'web.dev', 'MDN: CSS': 'MDN', 'W3Schools CSS tutorial': 'W3Schools',
             'Frontend Mentor challenges': 'Frontend Mentor', 'freeCodeCamp curriculum': 'freeCodeCamp',
             'MDN: Flexbox': 'MDN Flexbox', 'MDN: CSS grid layout': 'MDN Grid'}
    weeks_txt = f'{len(phases)} × {phase_weeks[0]:g} weeks' if len(set(phase_weeks)) == 1 else ' + '.join(f'{w:g}' for w in phase_weeks) + ' weeks'

    # ---------------------------------------------------------------- zones and cards
    zones = [
        {'id': 'z1', 'title': 'The student'},
        {'id': 'z2', 'title': 'What they tell us'},
        {'id': 'z3', 'title': 'Inside Student Co-Pilot'},
        {'id': 'z4', 'title': 'What comes out'},
        {'id': 'z5', 'title': 'Who acts on it'},
    ]
    cards = [
        ('student', 'z1', 'graduation-cap', 'plan', 'A beginner student', 'Wants to build full-stack web apps'),
        ('form', 'z2', 'clipboard-list', 'plan', 'The goal form', 'Goal, level, hours, weeks and pace'),
        ('check', 'z3', 'shield-check', 'plan', 'Check the form', 'The server checks every field again'),
        ('subject', 'z3', 'scan-search', 'plan', 'Spot the subject', 'Reads the goal to find its subject'),
        ('template', 'z3', 'list-checks', 'plan', 'Hand-written topic list', 'A starting syllabus for the subject'),
        ('ai', 'z3', '@ollama', 'ai', 'Free AI on the laptop', f'Qwen2.5 3B in Ollama: no internet, no fee'),
        ('verify', 'z3', 'file-check', 'plan', "Check the AI's answer", 'Right shape? If not, ask again or refuse'),
        ('time', 'z3', 'calendar-clock', 'plan', 'Fit the time plan', 'Weeks and hours must fit what the student has'),
        ('links', 'z3', 'link', 'plan', 'Subtopics and links', 'What to cover, and checked places to learn it'),
        ('save', 'z3', 'lock', 'plan', 'Saved privately', 'Only this student can open it'),
        ('roadmap', 'z4', 'map', 'plan', 'The roadmap', 'Phases, topics, milestones and hours'),
        ('topic', 'z4', 'book-open', 'plan', 'One topic: CSS', f'“{css["title"]}”, up close'),
        ('studies', 'z5', 'trending-up', 'plan', 'Starts studying', 'Works topic by topic, ticking each off'),
    ]
    nodes, x, prev_zone = [], 170, None
    for i, (nid, zone, icon, line, title, sub) in enumerate(cards):
        if prev_zone is not None:
            x += STEP + (ZONE_GAP if zone != prev_zone else 0)
        prev_zone = zone
        above = i % 2 == 0
        y = Y - STEM - CARD_H if above else Y + STEM
        nodes.append({'id': nid, 'zone': zone, 'x': x - CARD_W / 2, 'y': y, 'w': CARD_W, 'h': CARD_H, 'sx': x, 'sy': Y,
                      'above': above, 'icon': icon, 'line': line, 'title': title, 'subtitle': sub, 'value': ''})
    by = {n['id']: n for n in nodes}

    # zone bands: halfway between the last station of one zone and the first of the next
    for z in zones:
        xs = [n['sx'] for n in nodes if n['zone'] == z['id']]
        z['x0'], z['x1'] = min(xs), max(xs)
    for a, b in zip(zones, zones[1:]):
        mid = (a['x1'] + b['x0']) / 2
        a['right'] = b['left'] = mid
    zones[0]['left'] = zones[0]['x0'] - 160
    zones[-1]['right'] = max(zones[-1]['x1'] + 160, nodes[11]['x'] + CARD_W + 30 + SHOT_W + 40)
    for z in zones:
        left, right = z.pop('left'), z.pop('right')
        z.update({'x': left, 'w': right - left, 'y': 96, 'h': Y + STEM + CARD_H + 90 - 96})
        del z['x0'], z['x1']

    labels = ['fills in', 'sends', 'valid form', 'subject', 'topics + form', 'AI draft',
              'checked draft', 'fitted plan', 'full plan', 'roadmap', 'each topic', 'studies']
    edges = []
    for i, (a, b) in enumerate(zip(nodes, nodes[1:])):
        edges.append({'id': f'e{i}', 'from': a['id'], 'to': b['id'], 'label': labels[i],
                      'line': 'ai' if a['id'] == 'ai' else 'plan',
                      'points': [[a['sx'], Y], [b['sx'], Y]],
                      # label sits on the side of the source card, away from the destination's stem
                      'labelAbove': a['above']})

    tn = by['topic']
    # beside the topic card, below the line, where no other card sits
    shot = {'node': 'topic', 'x': tn['x'] + CARD_W + 30, 'y': tn['y'], 'w': SHOT_W,
            'caption': 'The real screen: this topic in the saved roadmap (live run)'}

    # ---------------------------------------------------------------- stories
    def step(node, title, text, chain=None, label=None, values=None, count=None, shot=False, also=()):
        return {k: v for k, v in {'node': node, 'title': title, 'text': text, 'chain': chain, 'label': label,
                                  'values': values or {}, 'count': count, 'shot': shot, 'also': list(also)}.items()
                if v is not None}

    goal = inputs['goal']
    hours_week = inputs['studyHours']
    main = [
        step('student', 'Meet our student',
             f'A beginner who wants to “{goal[0].lower() + goal[1:]}”, with {hours_week} hours a week for '
             f'{inputs["targetDuration"]} weeks. The person is our story; every value you will see is from a real run.',
             values={'student': f'{hours_week} h a week · {inputs["targetDuration"]} weeks'}),
        step('form', 'One short form',
             f'They type the goal and pick Beginner, {hours_week} hours a week, {inputs["studyDaysPerWeek"]} days a week, '
             f'{inputs["targetDuration"]} weeks and a steady pace.',
             chain=['e0'], label='“Learn web development…”',
             values={'form': f'{hours_week} h/week × {inputs["targetDuration"]} weeks'}),
        step('check', 'Is the form sensible?',
             'The server checks every field again. It never trusts the browser, and a bad form never reaches the AI.',
             chain=['e1'], label=f'{hours_week} h/week · {inputs["targetDuration"]} weeks · Beginner',
             values={'check': 'All fields valid'}),
        step('subject', 'What subject is this?',
             f'Words in the goal, such as “web” and “full-stack”, point to one subject: {area.lower()}.',
             chain=['e2'], label='“…full-stack web apps”', values={'subject': area}),
        step('template', 'Start from a hand-written list',
             f'Our list for {area.lower()} has {len(template)} topics, from “{template[0][0]}” to “{template[-1][0]}”. '
             'The AI gets it as a guide, so the plan covers the right ground.',
             chain=['e3'], label=area, values={'template': f'{len(template)} topics'}),
        step('ai', 'Ask the AI: free, and on this laptop',
             f'Qwen2.5 (3B) runs in Ollama on the laptop\'s graphics card: no internet, no key, no fee. '
             f'This plan took {GENERATION_SECONDS:.1f} seconds (the timer here runs faster).',
             chain=['e4'], label=f'{len(template)} topics + the form',
             count={'node': 'ai', 'to': GENERATION_SECONDS, 'decimals': 1, 'suffix': ' s'}),
        step('verify', 'The draft comes back',
             f'The AI answers with {len(phases)} phases, {len(topics)} topics and a {ai_weeks}-week schedule. '
             'Purple marks material written by the AI.',
             chain=['e5'], label=f'{len(phases)} phases · {len(topics)} topics · {ai_weeks} weeks',
             values={'verify': 'Checking…'}),
        step('verify', 'Is the answer well-formed?',
             'Every field is checked against the expected shape. A broken answer is sent back once with the problems '
             'listed, then refused. This one passed.',
             values={'verify': 'Passed'}),
        step('time', f'Plot twist: the AI planned {ai_weeks} weeks. The student has {target_weeks}. Who wins?',
             f'The student. The server stretches each phase to {phase_weeks[0]:g} weeks (rounded to half weeks) '
             'and writes the change on the plan, so nothing is hidden.',
             chain=['e6'], label=f'{ai_weeks} weeks planned', values={'time': f'{ai_weeks} → {target_weeks} weeks'}),
        step('time', 'Do the hours fit?',
             f'{len(topics)} topics × {topics[0]["estimatedHours"]} hours = {hours} hours, out of the {capacity} hours '
             f'the student has. That is enough, so nothing is added.',
             values={'time': f'{hours} of {capacity} hours'}),
        step('links', 'What to cover',
             f'Every topic lists what to study inside it: {subtopics} subtopics in all, such as '
             f'“{" · ".join(css["subtopics"])}” for CSS.',
             chain=['e7'], label=f'{len(topics)} topics · {hours} h', values={'links': f'{subtopics} subtopics'}),
        step('links', 'Where to learn it. Did the AI make up the links? No.',
             f'The AI is told not to write links. All {len(links)} come from our hand-checked list of {curated_total} '
             '(MDN, W3Schools, web.dev, javascript.info and more).',
             values={'links': f'{subtopics} subtopics · {len(links)} links'}),
        step('save', 'Saved for this student only',
             'The plan is stored under their account. Anyone else who asks for it is told it does not exist.',
             chain=['e8'], label=f'{subtopics} subtopics · {len(links)} links', values={'save': 'Private'}),
        step('roadmap', 'The plan',
             f'“{record["title"]}”: {len(phases)} phases ({weeks_txt}), {len(topics)} topics, {hours} hours '
             f'and {milestones} milestones.',
             chain=['e9'], label=record['title'],
             values={'roadmap': f'{len(phases)} phases · {len(topics)} topics · {hours} h'}),
        step('topic', 'One topic, ready to study',
             f'“{css["title"]}”: {" · ".join(css["subtopics"])}, with {len(css["resources"])} ticked links and a '
             f'practice task. Beside it is the real screen.',
             chain=['e10'], label=css['title'], shot=True,
             values={'topic': f'{len(css["subtopics"])} subtopics · {len(css["resources"])} links'}),
        step('studies', 'Off they go',
             f'The student starts at 0 of {len(topics)} topics and ticks each one off; the dashboard counts the hours. '
             '(The studying is our story.)',
             chain=['e11'], label=f'0 / {len(topics)} done', values={'studies': f'0 / {len(topics)} topics done'}),
    ]

    closeup = [
        step('template', 'The starting point for CSS',
             f'Our list says CSS covers: {"; ".join(css_t[1])}.',
             values={'template': f'CSS: {len(css_t[1])} subtopics'}),
        step('ai', 'The AI writes the topic',
             f'It names it “{css["title"]}”, gives it {css["estimatedHours"]} hours, picks {len(css["subtopics"])} '
             f'subtopics and sets a task: “{css["exercise"]}”',
             chain=['e4'], label='CSS: ' + str(len(css_t[1])) + ' subtopics',
             values={'ai': f'{css["title"]} · {css["estimatedHours"]} h'}),
        step('verify', 'Shape check',
             f'A topic needs a name, hours and subtopics. This one has all three, with {len(css["subtopics"])} '
             'subtopics, so it passes.',
             chain=['e5'], label=' · '.join(css['subtopics']), values={'verify': f'{len(css["subtopics"])} subtopics ✓'}),
        step('time', 'Its hours count towards the plan',
             f'Its {css["estimatedHours"]} hours are part of the {hours} the plan asks for, out of {capacity} available.',
             chain=['e6'], label=f'{css["estimatedHours"]} hours', values={'time': f'{hours} of {capacity} hours'}),
        step('links', 'Enough subtopics?',
             f'At least 3 are needed. It has {len(css["subtopics"])}, so none are added from our list.',
             chain=['e7'], label=css['title'], values={'links': f'{len(css["subtopics"])} subtopics: enough'}),
        step('links', 'Matching links by name',
             f'“CSS” in the topic name scores +3, each matching subtopic +1, and a web site +1. '
             f'web.dev scores {sc["web.dev: Learn CSS"]}; MDN and W3Schools score {sc["MDN: CSS"]}.',
             values={'links': f'web.dev {sc["web.dev: Learn CSS"]} · MDN {sc["MDN: CSS"]} · W3Schools {sc["W3Schools CSS tutorial"]}'}),
        step('links', 'Places to practise',
             f'Frontend Mentor and freeCodeCamp both list CSS, so they score {sc["Frontend Mentor challenges"]} each '
             'and join the list.',
             values={'links': f'+ Frontend Mentor {sc["Frontend Mentor challenges"]} · freeCodeCamp {sc["freeCodeCamp curriculum"]}'}),
        step('links', 'Only five make the cut',
             f'{" and ".join(short[c["title"]] for c in cut)} match one subtopic each (score '
             f'{cut[0]["score"]}), so they miss the limit of five. Only web-development sites were considered.',
             values={'links': ' · '.join(f'{short[c["title"]]} {c["score"]}' for c in cut) + ': cut'}),
        step('save', 'Saved with its ticks',
             'Each link is stored with a mark that says it came from the checked list.',
             chain=['e8'], label=f'{len(kept)} checked links', values={'save': f'{len(kept)} links, all checked'}),
        step('topic', 'What the student sees',
             f'Subtopic chips and {len(kept)} links with green ticks: {", ".join(short[k] for k in kept)}. '
             'This is the real screen from the live run.',
             chain=['e9', 'e10'], label=css['title'], shot=True,
             values={'roadmap': f'{len(phases)} phases · {len(topics)} topics · {hours} h',
                     'topic': f'{len(css["subtopics"])} subtopics · {len(kept)} links'}),
    ]

    trust = [
        step('check', 'Every input is checked on the server',
             'An automated test sends a bad form and confirms it is refused with a clear message, and that the AI is '
             'never asked.',
             values={'check': 'Tested: bad forms never reach the AI'}),
        step('ai', 'Free for everyone',
             f'No key, no fee, for students or the team. Measured on this laptop: roadmap {TIMINGS["roadmap"]}, project '
             f'ideas {TIMINGS["ideas"]}, quiz {TIMINGS["quiz"]}. A hosted AI would answer faster.',
             values={'ai': f'Free · roadmap {TIMINGS["roadmap"]}'}),
        step('verify', 'No broken plan reaches the student',
             'If an answer has the wrong shape it is sent back once with the problems listed; if it is still wrong, the '
             'student sees an error, never a made-up plan. Tests cover both.',
             values={'verify': 'Tested: retry once, then refuse'}),
        step('time', "The student's time is respected",
             'Plans that do not fit the weeks or the hours are rescaled, and each change is written on the plan. '
             'A test checks it.',
             values={'time': 'Tested: rescaled, and said so'}),
        step('links', 'Every link is from a checked list',
             f'All {curated_total} links opened when they were added; LeetCode and Codeforces block automatic checks '
             'but are their public problem pages. Links the AI invents are dropped, and a test proves it.',
             values={'links': f'{curated_total} checked · invented ones dropped'}),
        step('save', 'Private by design',
             "A test signs in as a second student and asks for the first student's roadmap, notes, quiz and answers. "
             'Every answer is “not found”.',
             values={'save': 'Tested: others get “not found”'}),
        step('roadmap', f'{TESTS["tests"]} automated tests pass',
             f'Re-run on {TESTS["date"]}: {TESTS["files"]} test files, {TESTS["tests"]} tests, all passing. The tests use '
             'a stand-in for the AI so results repeat; the live runs on this page used the real local AI.',
             values={'roadmap': f'{TESTS["tests"]} / {TESTS["tests"]} tests pass'}),
    ]

    stories = [
        {'id': 'main', 'button': 'One roadmap, start to finish', 'steps': main,
         'source': f'Live run · {record["createdAt"][:10]} · {model} via Ollama'},
        {'id': 'closeup', 'button': 'Close-up: one topic', 'steps': closeup,
         'source': f'Same run · link scores replayed with the project\'s own code'},
        {'id': 'trust', 'button': 'Why trust it', 'steps': trust,
         'source': f'Automated tests re-run {TESTS["date"]} · live timings from the README'},
    ]
    return {'zones': zones, 'nodes': nodes, 'edges': edges, 'shot': shot, 'stories': stories,
            'world': {'w': zones[-1]['x'] + zones[-1]['w'], 'h': zones[0]['y'] + zones[0]['h']}}
