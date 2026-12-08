import Link from 'next/link';
import { ArrowRight, Check, Quote } from 'lucide-react';
import { LandingMotion } from '@/components/landing-motion';
import { Logo } from '@/components/layout/logo';

export const metadata = { title: 'Student Co-Pilot: roadmaps, project ideas and quizzes from your notes' };

const RED = '#ef4b52';
const BLUE = '#4b8af0';
const GREEN = '#2fbf72';

const BREAKDOWN = [
  ['Skill match', 78],
  ['Domain & interests', 92],
  ['Difficulty fit', 100],
  ['Objective alignment', 81],
  ['Time feasibility', 100],
] as const;

function ExampleTag({ dark }: { dark?: boolean }) {
  return (
    <span className={`rounded px-1.5 pt-[3px] pb-0.5 text-[11px] font-bold ${dark ? 'bg-white/10 text-white/70' : 'bg-sunken text-muted'}`}>Example</span>
  );
}

function Bullet({ letter, color }: { letter: string; color: string }) {
  return (
    <span
      aria-hidden
      className="mr-3 inline-flex size-[0.9em] translate-y-[-0.06em] items-center justify-center rounded-full align-middle text-[0.42em] font-extrabold text-white"
      style={{ background: color }}
    >
      <span className="translate-y-[0.08em]">{letter}</span>
    </span>
  );
}

function Stop({ x, y, color, label, sub, state = 'done', anchor = 'start', dx = 14, dy = -14 }: {
  x: number;
  y: number;
  color: string;
  label: string;
  sub?: string;
  state?: 'done' | 'here' | 'ahead';
  anchor?: 'start' | 'end' | 'middle';
  dx?: number;
  dy?: number;
}) {
  return (
    <g>
      {state === 'here' && <circle cx={x} cy={y} r="17" fill="none" stroke="#ffc20e" strokeWidth="2" opacity="0.6" />}
      <circle cx={x} cy={y} r={state === 'here' ? 10 : 8} fill={state === 'done' ? color : state === 'here' ? '#fff' : '#151515'} stroke={state === 'here' ? '#ffc20e' : color} strokeWidth="4.5" />
      <text x={x + dx} y={y + dy} textAnchor={anchor} fill="#fff" fontSize="14" fontWeight="700">
        {label}
      </text>
      {sub && (
        <text x={x + dx} y={y + dy + 17} textAnchor={anchor} fill="rgb(255 255 255 / 0.6)" fontSize="12">
          {sub}
        </text>
      )}
    </g>
  );
}

function HeroMap() {
  return (
    <svg viewBox="0 0 640 540" className="h-auto w-full" role="img" aria-labelledby="map-title map-desc">
      <title id="map-title">Example network map</title>
      <desc id="map-desc">
        Three lines meet at your profile. The Plan line runs from your goal through React fundamentals to Node.js and REST APIs. The Build line runs from your skills to a
        recommended project scored 88 out of 100. The Test line runs from your notes to a ten-question quiz and an 8 out of 10 score.
      </desc>
      <g fill="none" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M30 270 H620" stroke={RED} className="draw-line" style={{ ['--len' as string]: 600 }} />
        <path d="M110 80 L300 270 L420 390 H620" stroke={BLUE} className="draw-line" style={{ ['--len' as string]: 640, animationDelay: '120ms' }} />
        <path d="M90 480 L300 270 L420 150 H620" stroke={GREEN} className="draw-line" style={{ ['--len' as string]: 640, animationDelay: '240ms' }} />
      </g>
      <Stop x={60} y={270} color={RED} label="Your goal" sub="10 weeks · 12 h/wk" dx={0} dy={-26} anchor="start" />
      <Stop x={420} y={270} color={RED} label="React" sub="done" dx={0} dy={-26} anchor="middle" />
      <Stop x={520} y={270} color={RED} label="Node.js & APIs" sub="you are here" state="here" dx={0} dy={34} anchor="middle" />
      <Stop x={615} y={270} color={RED} label="" state="ahead" dx={0} dy={0} />

      <Stop x={130} y={100} color={BLUE} label="Your skills" sub="React · Node.js · SQL" />
      <Stop x={560} y={390} color={BLUE} label="Exam System" sub="scored 88/100" state="here" dx={0} dy={34} anchor="middle" />

      <Stop x={110} y={460} color={GREEN} label="photosynthesis.pdf" sub="your notes" dx={16} dy={4} />
      <Stop x={500} y={150} color={GREEN} label="10 questions" sub="from your notes" dx={0} dy={-30} anchor="middle" />
      <Stop x={600} y={150} color={GREEN} label="8/10" state="here" dx={0} dy={36} anchor="middle" />

      <circle cx="300" cy="270" r="24" fill="#151515" stroke="#fff" strokeWidth="7" />
      <circle cx="300" cy="270" r="7" fill="#ffc20e" />
      <rect x="226" y="304" width="148" height="26" rx="5" fill="#ffc20e" />
      <text x="300" y="322" textAnchor="middle" fill="#151515" fontSize="14" fontWeight="800">
        Your profile
      </text>
    </svg>
  );
}

function LineSection({
  color,
  letter,
  name,
  title,
  children,
  example,
  last,
}: {
  color: string;
  letter: string;
  name: string;
  title: string;
  children: React.ReactNode;
  example: React.ReactNode;
  last?: boolean;
}) {
  return (
    <article
      data-line-section
      className="relative grid grid-cols-[minmax(0,1fr)] gap-10 pb-20 pl-14 sm:pl-20 lg:grid-cols-[1fr_1.05fr] lg:items-start"
      style={{ ['--c' as string]: color }}
    >
      <span
        aria-hidden
        className={`absolute top-0 left-[19px] w-2 overflow-hidden rounded-full sm:left-[27px] ${last ? 'h-24' : 'bottom-0'}`}
        style={{ background: `${color}33` }}
      >
        <span className="block h-full w-full origin-top rounded-full" style={{ background: color, transform: 'scaleY(var(--p, 1))' }} />
      </span>
      <span
        aria-hidden
        data-station
        className="absolute top-0 left-0 flex size-12 items-center justify-center rounded-full text-lg font-extrabold text-white ring-[6px] ring-canvas sm:left-2"
        style={{ background: color }}
      >
        <span className="translate-y-[1px]">{letter}</span>
      </span>
      <div className="pt-1.5" data-reveal>
        <h3 className="text-[1.9rem] leading-tight font-extrabold tracking-tight">
          <span className="sr-only">{name} line: </span>
          {title}
        </h3>
        <div className="mt-4 max-w-xl text-[16px] leading-relaxed text-ink-2">{children}</div>
      </div>
      {/* Below 360px the indent leaves too little room for the example card, so it slides over the line. */}
      <div data-reveal="card" className="max-[359px]:relative max-[359px]:z-10 max-[359px]:-ml-14" style={{ ['--i' as string]: 2 }}>
        {example}
      </div>
    </article>
  );
}

export default function LandingPage() {
  return (
    <div className="bg-canvas">
      <div className="bg-[#151515] text-white">
        <header className="mx-auto flex max-w-[1240px] items-center justify-between px-5 py-5 sm:px-8">
          <Logo tone="light" />
          <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
            <a href="#how" className="hidden rounded-lg px-3 py-2 text-sm font-bold text-white/75 hover:text-white sm:block">
              How it works
            </a>
            <Link href="/login" className="rounded-lg px-2.5 py-2 text-sm font-bold whitespace-nowrap text-white/75 hover:text-white sm:px-3">
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex h-9 items-center rounded-lg bg-signal px-3 pt-px text-[13px] font-extrabold whitespace-nowrap text-ink transition-colors hover:bg-white sm:px-3.5"
            >
              <span className="sm:hidden">Sign up</span>
              <span className="hidden sm:inline">Create account</span>
            </Link>
          </nav>
        </header>

        <section className="mx-auto grid max-w-[1240px] items-center gap-10 px-5 pt-8 pb-16 sm:px-8 lg:grid-cols-[1fr_1.15fr] lg:pt-12 lg:pb-24">
          <div>
            <h1 className="text-[2.7rem] leading-[1.02] font-extrabold tracking-[-0.03em] sm:text-[3.7rem]">
              <span className="block">
                <Bullet letter="P" color="#d6262e" />
                Plan what to learn.
              </span>
              <span className="block">
                <Bullet letter="B" color="#1d5fc4" />
                Build what fits.
              </span>
              <span className="block">
                <Bullet letter="T" color="#0e8a4b" />
                Prove you know it.
              </span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-relaxed text-white/75">
              Student Co-Pilot turns your goal, skills and notes into a study roadmap sized to your week, project ideas ranked with the reasons shown, and quizzes written
              only from the material you upload.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link
                href="/register"
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-signal px-6 pt-px text-[15px] font-extrabold text-ink transition-colors hover:bg-white"
              >
                Start for free <ArrowRight className="size-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex h-12 items-center rounded-lg border-[1.5px] border-white/35 px-6 pt-px text-[15px] font-bold text-white transition-colors hover:border-white"
              >
                I have an account
              </Link>
            </div>
          </div>
          <div className="relative will-change-transform" data-hero-map>
            <div className="absolute top-0 right-0">
              <ExampleTag dark />
            </div>
            <HeroMap />
          </div>
        </section>
      </div>

      <main>
        <section id="how" className="mx-auto max-w-[1240px] px-5 pt-20 sm:px-8">
          <div className="mb-16 max-w-2xl" data-reveal>
            <h2 className="text-[2.2rem] leading-tight font-extrabold tracking-tight">One profile, three lines that interchange</h2>
            <p className="mt-3 text-[17px] leading-relaxed text-muted">
              A recommended project becomes a roadmap for its skill gaps. A roadmap checkpoint becomes a quiz on your own notes. Add your skills once and every line uses
              them.
            </p>
          </div>

          <LineSection
            color="#d6262e"
            letter="P"
            name="Plan"
            title="A roadmap that fits your week"
            example={
              <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-extrabold">Phase 3 · Node.js and REST APIs</span>
                  <ExampleTag />
                </div>
                <ol className="relative mt-5">
                  <span aria-hidden className="absolute top-3 bottom-3 left-[9px] w-1.5 rounded-full bg-plan-100" />
                  <span aria-hidden className="absolute top-3 left-[9px] h-[38%] w-1.5 rounded-full bg-plan-600" />
                  {[
                    ['Express routing and middleware', '6 h', 'done'],
                    ['Designing REST endpoints', '5 h', 'done'],
                    ['Authentication with sessions', '7 h', 'here'],
                    ['Mini-project: notes API', '8 h', 'ahead'],
                  ].map(([t, h, s]) => (
                    <li key={t} className="relative flex items-center gap-4 py-2.5">
                      <span
                        aria-hidden
                        className={`relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border-[4px] ${
                          s === 'done' ? 'border-plan-600 bg-plan-600 text-white' : s === 'here' ? 'border-ink bg-white' : 'border-plan-600 bg-white'
                        }`}
                      >
                        {s === 'done' && <Check className="size-3" strokeWidth={4} />}
                      </span>
                      <span className={`flex-1 text-[15px] ${s === 'done' ? 'text-muted line-through decoration-plan-600/50' : 'font-bold text-ink'}`}>{t}</span>
                      {s === 'here' && <span className="rounded bg-signal px-1.5 pt-[3px] pb-0.5 text-[11px] font-extrabold">Next</span>}
                      <span className="tabular text-sm text-muted">{h}</span>
                    </li>
                  ))}
                </ol>
              </div>
            }
          >
            <p>
              Give your goal, current level, existing skills, weekly hours and deadline. You get phases in prerequisite order, topics with hour estimates, practice
              exercises, milestones and revision checkpoints. Tick them off and the line fills in.
            </p>
            <p className="mt-3 text-[15px] text-muted">The plan is checked against your real time budget before it is saved.</p>
          </LineSection>

          <LineSection
            color="#1d5fc4"
            letter="B"
            name="Build"
            title="Project ideas with the reasoning shown"
            example={
              <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[17px] leading-snug font-extrabold">Online Examination System with Proctoring Logs</p>
                    <p className="mt-1 text-sm text-muted">Web Development · Intermediate · 8 weeks</p>
                  </div>
                  <div className="text-right">
                    <p className="platform-num text-[2.6rem] text-build-600">88</p>
                    <p className="text-xs font-bold text-muted">out of 100</p>
                  </div>
                </div>
                <dl className="mt-5 space-y-3">
                  {BREAKDOWN.map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[9.5rem_1fr_2rem] items-center gap-3 text-sm">
                      <dt className="text-ink-2">{k}</dt>
                      <div className="relative h-1.5 rounded-full bg-build-100">
                        <div className="h-full rounded-full bg-build-600" style={{ width: `${v}%` }} />
                      </div>
                      <dd className="tabular text-right font-bold">{v}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4 text-xs">
                  <span className="rounded bg-test-50 px-2 pt-[3px] pb-0.5 font-bold text-test-700">Have: React, Node.js, SQL</span>
                  <span className="rounded bg-warn-50 px-2 pt-[3px] pb-0.5 font-bold text-warn-600">To learn: REST APIs</span>
                  <span className="ml-auto">
                    <ExampleTag />
                  </span>
                </div>
              </div>
            }
          >
            <p>
              Projects are scored on skill match, interests, difficulty, your learning objectives and the weeks you have, with semantic similarity from the all-MiniLM-L6-v2
              sentence model. Every idea lists the skills you still need, and one click turns it into a roadmap.
            </p>
            <p className="mt-3 flex items-start gap-2.5 text-[15px] text-muted">
              <span aria-hidden className="mt-2 h-0 w-7 shrink-0 border-t-[4px] border-dashed border-ai-600" />
              When the catalog has too few good fits, an AI model proposes new ideas. They are drawn as a dashed violet line and labelled AI-generated.
            </p>
          </LineSection>

          <LineSection
            color="#0e8a4b"
            letter="T"
            name="Test"
            title="Quizzes from your own notes"
            last
            example={
              <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-extrabold">Question 4 of 10</span>
                  <ExampleTag />
                </div>
                <p className="mt-3 text-[17px] font-extrabold text-ink">Where in the chloroplast does the Calvin cycle take place?</p>
                <div className="mt-4 space-y-2">
                  {['Thylakoid membrane', 'Stroma', 'Outer membrane', 'Granum lumen'].map((o, i) => (
                    <div
                      key={o}
                      className={`flex items-center gap-3 rounded-lg border-[1.5px] px-3.5 py-2.5 text-[15px] ${i === 1 ? 'border-test-600 bg-test-50 font-bold' : 'border-line'}`}
                    >
                      <span
                        className={`flex size-6 items-center justify-center rounded-full pt-px text-xs font-extrabold ${i === 1 ? 'bg-test-600 text-white' : 'bg-sunken text-ink-2'}`}
                      >
                        {String.fromCharCode(65 + i)}
                      </span>
                      {o}
                    </div>
                  ))}
                </div>
                <p className="mt-4 flex gap-2 rounded-lg bg-canvas p-3 text-[13px] text-ink-2">
                  <Quote className="size-3.5 shrink-0 text-faint" aria-hidden /> “The Calvin cycle takes place in the stroma.” (from your notes)
                </p>
              </div>
            }
          >
            <p>
              Upload a PDF, Word document or text file. Multiple-choice and short-answer questions are written from that material only, and every question carries the
              passage it came from. Questions whose passage can&apos;t be found in your document are thrown out.
            </p>
            <p className="mt-3 text-[15px] text-muted">Answers autosave while you work; every attempt keeps its score, explanations and history.</p>
          </LineSection>
        </section>

        <section className="mx-auto max-w-[1240px] px-5 pb-20 sm:px-8">
          <div className="overflow-hidden rounded-2xl border border-line bg-surface" data-reveal="board">
            <h2 className="bg-signal px-6 pt-3.5 pb-3 text-lg font-extrabold text-ink">Service information</h2>
            <dl className="divide-y divide-line">
              {[
                ['Checked output', 'Every roadmap, idea and question has to pass a strict schema check before you see it. A failure shows an error and a retry button, never a stand-in result.'],
                ['AI ideas are labelled', 'Catalog projects and AI-generated ideas look different, and generated ideas are never presented as tested or verified.'],
                ['No pretend OCR', 'A scanned, image-only PDF has no text to read, so you are told that instead of getting invented questions.'],
                ['Your material stays yours', 'Uploaded files are read in memory and thrown away. Only the extracted text is kept, and only you can see it.'],
              ].map(([t, b], i) => (
                <div key={t} data-reveal="row" style={{ ['--i' as string]: i + 1 }} className="grid gap-1 px-6 py-4 sm:grid-cols-[14rem_1fr] sm:gap-6">
                  <dt className="font-extrabold">{t}</dt>
                  <dd className="text-[15px] leading-relaxed text-ink-2">{b}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="px-5 pb-20 sm:px-8">
          <div className="relative mx-auto max-w-[1240px] overflow-hidden rounded-2xl bg-[#151515] px-8 py-12 text-white sm:px-12" data-reveal="terminus">
            <svg aria-hidden viewBox="0 0 400 120" preserveAspectRatio="none" className="absolute inset-y-0 right-0 hidden h-full w-[42%] lg:block">
              <g fill="none" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
                <path className="cta-line" pathLength={1} d="M0 30 H210 L250 60 H330" stroke={RED} />
                <path className="cta-line" pathLength={1} d="M0 60 H330" stroke={BLUE} style={{ transitionDelay: '120ms' }} />
                <path className="cta-line" pathLength={1} d="M0 90 H210 L250 60 H330" stroke={GREEN} style={{ transitionDelay: '240ms' }} />
              </g>
            </svg>
            <div className="relative flex flex-col items-start gap-6 lg:max-w-[58%]">
              <div>
                <h2 className="text-[2rem] leading-tight font-extrabold">Set up your profile in a minute.</h2>
                <p className="mt-2 text-white/70">Add your skills once; all three lines use them.</p>
              </div>
              <Link
                href="/register"
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-signal px-6 pt-px text-[15px] font-extrabold text-ink transition-colors hover:bg-white"
              >
                Create your account <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <LandingMotion />
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-2 px-5 py-8 text-sm text-muted sm:flex-row sm:justify-between sm:px-8">
          <p>Student Co-Pilot · an academic project, IET DAVV Indore</p>
          <p>Roadmaps · Project recommendations · Quizzes from notes</p>
        </div>
      </footer>
    </div>
  );
}
