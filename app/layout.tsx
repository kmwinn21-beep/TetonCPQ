import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppShell } from '@/components/AppShell';
import { allowed } from '@/lib/auth/permissions';
import { getSessionUser } from '@/lib/auth/server';

export const metadata: Metadata = {
  title: 'Teton Proposal Generator',
  description: 'Deal assumptions, ROI model, pricing guardrails and proposals for Teton sales.',
  // Saved to a phone's Home Screen it runs as one app across every page (see app/manifest.ts).
  appleWebApp: { capable: true, title: 'Proposals', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Content may run under the notch and home indicator; the phone header and sheets pad themselves with the safe-area insets.
  viewportFit: 'cover',
  themeColor: '#1E1E1E',
};

export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser().catch(() => null);
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        <AppShell user={user ? { name: user.name, email: user.email, role: user.role, settings: user.role === 'admin' || allowed(user, 'types.manage') || allowed(user, 'commission.manage'), commission: allowed(user, 'commission.calculator'), usage: allowed(user, 'usage.view') } : null}>{children}</AppShell>
      </body>
    </html>
  );
}
