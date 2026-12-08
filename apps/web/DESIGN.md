# Design: metro map

Student Co-Pilot is drawn as a transit network. The three modules are three lines that interchange at the student's profile, and every screen shows where you are on a line.

## Lines and colour

| Role | Token | Hex | Used for |
|---|---|---|---|
| Plan line | `plan-600` | `#d6262e` | Roadmaps, roadmap progress, topic ticks |
| Build line | `build-600` (= `brand-600`) | `#1d5fc4` | Project ideas, saved projects, links, focus ring |
| Test line | `test-600` | `#0e8a4b` | Quizzes, results, history |
| Proposed line | `ai-600` | `#7446d8` | AI-generated material only, always dashed |
| Signal | `signal` | `#ffc20e` | "You are here", mock-mode notice, selection, primary button underline |
| Signage black | `ink` | `#151515` | Text, primary buttons, sidebar, dark map panels |
| Platform ground | `canvas` | `#f3f3ef` | Page background; panels are white with 1px `line` rules |

On dark panels the lines use brighter variants (`#ef4b52`, `#4b8af0`, `#2fbf72`) so they keep contrast. Semantic `ok`, `warn` and `bad` stay for state only.

## Type

Overpass (a highway-signage face) for everything. Headings are `font-extrabold` with slight negative tracking. Scores, progress and counts use the `platform-num` utility: weight 800, tabular figures, tight leading, set large like platform numbers.

## Components

- **Line bullet** (`LineBullet`): a filled circle with the line letter (P, B, T, AI). Sits beside page titles and section headings.
- **Roundel** (`Roundel`): a station. Done = filled in line colour, ahead = white with a line-colour ring, here = white with a black or signal ring and a slow pulse.
- **Line progress** (`LineProgress`, `ProgressBar`): a 6px line with a pale track, the solid part ending at a station marker.
- **Station sign** (`StationSign` / `PageHeader`): the page title with its line bullet, then the line running full width under it with a terminus at each end. The line is inferred from the route.
- **Sidebar**: a vertical route diagram. Dashboard is the interchange at the top, then each line with its stations.
- **Buttons**: primary is signage black with a signal-yellow underline; secondary is outlined in ink and inverts on hover; the AI variant is violet with a dashed outline.
- **AI material**: dashed violet border, a dashed stripe across the top of project cards, and the `ProposedIcon` (dashed line into an open station). Labels saying an idea is AI-generated and unverified stay on every AI item.

## Motion

One idea: the network gets drawn. Lines grow out of their first station and each station lights up as the line reaches it; "you are here" lights last and sends out one signal-yellow ring.

- **Dashboard (the focal moment):** the branches trace out of the interchange, each line fills to the student's position, finished stations light as the fill passes, and the platform numbers count up alongside (about 1.6 s in all).
- **Every page:** the page fades in (`template.tsx`); the station-sign line runs out from its left terminus; `LineProgress` and `ProgressBar` fill on arrival; lists marked `data-stagger` arrive 60 ms apart (capped at 12).
- **Feedback:** a ticked topic, a reached milestone or a chosen answer pops its station; the roadmap line segment grows down to the next station (`scaleY`).
- **Continuity:** the quiz navigator's travelled line follows the current question, and each question slides in from the side the student travelled; an opened roadmap phase unfolds.
- **Results:** the score counts up, verdict stations light one by one, then the verdict route is laid segment by segment.
- **Charts** (`charts.tsx`): weekly bars grow from empty week tracks; the score line draws in, with stations coloured by band (75%+ green, 50–74% amber, below 50% red), a 75% "good" zone, and the latest attempt as "you are here".

Utilities live in `globals.css` (`grow-x`, `station-on`, `trace`, `unfold`, `data-stagger`…) and take `--d` (delay) and `--dur` (duration). They fill backwards only, so nothing keeps a transform once it lands. `CountUp`, `cssVars` and `reachDelay` are in `components/motion.tsx`. With `prefers-reduced-motion`, everything lands at once and numbers show their final value.

## Layout

Content max width 1180px beside a 256px sidebar. On phones the sidebar becomes a black top bar and a drawer with the same route diagram, and wide line navigators scroll horizontally inside their panel rather than the page.
