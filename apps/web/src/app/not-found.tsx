import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { Logo } from '@/components/layout/logo';

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <Logo />
      <p className="platform-num mt-10 text-[6rem] text-plan-600">404</p>
      <h1 className="mt-3 text-3xl font-extrabold">This station doesn&apos;t exist</h1>
      <p className="mt-2 max-w-md text-muted">The page you were looking for does not exist or may have been deleted.</p>
      <Link href="/dashboard" className={buttonClass('primary', 'md', 'mt-6')}>
        Go to dashboard
      </Link>
    </div>
  );
}
