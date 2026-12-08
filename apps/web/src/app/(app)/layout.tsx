import { AppShell } from '@/components/layout/app-shell';
import { AuthProvider } from '@/components/layout/auth';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AppShell>{children}</AppShell>
    </AuthProvider>
  );
}
