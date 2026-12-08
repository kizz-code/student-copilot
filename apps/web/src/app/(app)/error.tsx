'use client';

import { useEffect } from 'react';
import { ErrorState } from '@/components/ui/feedback';

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return <ErrorState title="This page ran into a problem" message="An unexpected error occurred while showing this page. Your saved data is safe." onRetry={reset} />;
}
