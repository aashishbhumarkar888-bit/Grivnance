import type { Metadata } from 'next';
import { Noto_Sans, Spline_Sans_Mono } from 'next/font/google';
import { AdminSecretModal } from '@/components/AdminSecretModal';
import { JanSetuChatDrawer } from '@/components/JanSetuChatDrawer';
import { MapsQuotaBanner } from '@/components/MapsQuotaBanner';
import { AdminAccessProvider } from '@/context/AdminAccessContext';
import { AuthProvider } from '@/context/AuthContext';
import { JanSetuProvider } from '@/context/JanSetuContext';
import './globals.css';

const notoSans = Noto_Sans({
  subsets: ['latin', 'devanagari'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-sans',
});

const splineSansMono = Spline_Sans_Mono({
  subsets: ['latin'],
  weight: ['500', '600'],
  variable: '--font-spline-sans-mono',
});

export const metadata: Metadata = {
  title: 'JanSetu AI — Digital Public Service & Ward Transparency',
  description:
    'Voice-first digital public service platform for scheme eligibility receipts, grievance tracking, substantive resolution auditing, and open ward transparency.',
  openGraph: {
    title: 'JanSetu AI — Digital Public Service & Ward Transparency',
    description:
      'Voice-first digital public service platform for scheme eligibility receipts, grievance tracking, substantive resolution auditing, and open ward transparency.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'JanSetu AI — Digital Public Service & Ward Transparency',
    description:
      'Voice-first digital public service platform for scheme eligibility receipts, grievance tracking, substantive resolution auditing, and open ward transparency.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${notoSans.variable} ${splineSansMono.variable}`}>
      <body
        suppressHydrationWarning
        className="bg-light-surface text-light-on-surface font-sans antialiased"
      >
        <AuthProvider>
          <AdminAccessProvider>
            <JanSetuProvider>
              <MapsQuotaBanner />
              {children}
              <JanSetuChatDrawer />
              <AdminSecretModal />
            </JanSetuProvider>
          </AdminAccessProvider>
        </AuthProvider>
      </body>
    </html>
  );
}

