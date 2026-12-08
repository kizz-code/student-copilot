import type { Metadata, Viewport } from 'next';
import { Overpass } from 'next/font/google';
import { Toaster } from 'sonner';
import './globals.css';

const overpass = Overpass({ subsets: ['latin'], variable: '--font-overpass', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Student Co-Pilot', template: '%s · Student Co-Pilot' },
  description:
    'Study roadmaps sized to your weekly hours, project ideas ranked against your skills with the reasons shown, and quizzes written from the notes you upload.',
};

export const viewport: Viewport = {
  themeColor: '#f3f3ef',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={overpass.variable}>
      <body className="min-h-dvh">
        {children}
        <Toaster position="bottom-right" richColors closeButton toastOptions={{ style: { fontFamily: 'var(--font-sans)' } }} />
      </body>
    </html>
  );
}
