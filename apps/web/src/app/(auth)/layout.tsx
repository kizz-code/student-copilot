import Link from 'next/link';
import { Logo } from '@/components/layout/logo';

const LINES = [
  { letter: 'P', color: '#ef4b52', fill: '#d6262e', text: 'A study roadmap sized to the hours you actually have' },
  { letter: 'B', color: '#4b8af0', fill: '#1d5fc4', text: 'Project ideas ranked against your skills, with the reasons shown' },
  { letter: 'T', color: '#2fbf72', fill: '#0e8a4b', text: 'Quizzes written only from the notes you upload' },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(0,560px)]">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Link href="/" className="self-start" aria-label="Student Co-Pilot home">
          <Logo />
        </Link>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[400px]">{children}</div>
        </div>
        <p className="text-center text-xs text-muted">Your notes, roadmaps and results are private to your account.</p>
      </div>
      <aside className="relative hidden overflow-hidden bg-[#151515] text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <svg className="absolute top-0 right-0 h-[58%] w-full" viewBox="0 0 560 520" preserveAspectRatio="xMaxYMin meet" aria-hidden>
          <g fill="none" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round">
            <path d="M600 90 H360 L250 200 V520" stroke="#ef4b52" />
            <path d="M600 160 H390 L280 270 V520" stroke="#4b8af0" />
            <path d="M600 230 H420 L310 340 V520" stroke="#2fbf72" />
          </g>
          {[
            [470, 90, '#ef4b52'],
            [500, 160, '#4b8af0'],
            [530, 230, '#2fbf72'],
            [250, 330, '#ef4b52'],
            [280, 400, '#4b8af0'],
            [310, 470, '#2fbf72'],
          ].map(([x, y, c]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="11" fill="#151515" stroke={c as string} strokeWidth="6" />
          ))}
        </svg>
        <div />
        <div className="relative">
          <h2 className="max-w-sm text-[2.1rem] leading-[1.08] font-extrabold">Study plans, project ideas and quizzes from your own notes.</h2>
          <ul className="mt-8 space-y-4">
            {LINES.map((l) => (
              <li key={l.letter} className="flex items-start gap-3.5 text-[15px] text-white/80">
                <span
                  aria-hidden
                  className="flex size-7 shrink-0 items-center justify-center rounded-full pt-0.5 text-[13px] font-extrabold text-white"
                  style={{ background: l.fill }}
                >
                  {l.letter}
                </span>
                <span className="pt-1">{l.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
