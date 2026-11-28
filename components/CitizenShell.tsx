'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ClipboardCheck,
  Contrast,
  Home,
  Landmark,
  Languages,
  Radar,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { useJanSetu } from '@/context/JanSetuContext';
import { AuthAccountBadge } from './AuthAccountBadge';
import { PortalSwitcher } from './PortalSwitcher';

export function CitizenShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    language,
    toggleLanguage,
    textScale,
    setTextScale,
    highContrast,
    toggleHighContrast,
    isOffline,
    offlineSimulated,
    toggleOfflineSimulator,
    pendingOfflineCount,
    syncingOffline,
  } = useJanSetu();

  const scaleStyle =
    textScale === 'lg'
      ? { fontSize: '112%' }
      : textScale === 'sm'
      ? { fontSize: '94%' }
      : { fontSize: '100%' };

  const navItems = [
    {
      href: '/',
      labelEn: 'Home',
      labelHi: 'होम',
      icon: Home,
      active: pathname === '/',
    },
    {
      href: '/schemes',
      labelEn: 'My Schemes',
      labelHi: 'मेरी योजनाएं',
      icon: ClipboardCheck,
      active: pathname === '/schemes',
    },
    {
      href: '/grievance',
      labelEn: 'Track Ticket',
      labelHi: 'शिकायत ट्रैक',
      icon: Radar,
      active: pathname === '/grievance',
    },
    {
      href: '/receipts',
      labelEn: 'Receipts',
      labelHi: 'रसीदें',
      icon: ShieldCheck,
      active: pathname === '/receipts',
    },
  ];

  return (
    <div
      style={scaleStyle}
      className={`min-h-screen flex flex-col bg-light-surface text-light-on-surface ${
        highContrast ? 'high-contrast-mode' : ''
      }`}
    >
      {/* Top Gov Trust Strip & Accessibility Bar */}
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant">
        {/* 2px Indian Tricolor Accent Line */}
        <div className="grid grid-cols-3 h-0.5 w-full" aria-hidden="true">
          <div className="bg-tricolor-saffron" />
          <div className="bg-tricolor-white" />
          <div className="bg-tricolor-green" />
        </div>

        <div className="max-w-5xl mx-auto">
          {/* Brand + Offline Sync Simulator + Desktop Role Switcher Row */}
          <div className="px-4 md:px-6 pt-2.5 pb-1.5 flex flex-wrap items-center justify-between gap-3">
            <Link href="/" className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-light-primary text-light-on-primary inline-flex items-center justify-center shrink-0">
                <Landmark className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-base font-semibold text-light-primary leading-tight whitespace-nowrap">
                  JanSetu AI
                </p>
                <p className="text-xs font-semibold text-light-on-surface-variant whitespace-nowrap">
                  {language === 'hi' ? 'डिजिटल जन सेवा' : 'Digital Public Service'}
                </p>
              </div>
            </Link>

            <div className="flex items-center gap-2.5 flex-wrap">
              {/* Interactive Offline Mode Simulator / Sync Status Toggle */}
              <button
                type="button"
                onClick={toggleOfflineSimulator}
                aria-pressed={offlineSimulated}
                title="Toggle Offline Mode Simulator (Dexie IndexedDB queue)"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  isOffline
                    ? 'bg-light-warning-container text-light-on-warning-container border border-light-warning/30'
                    : 'bg-light-tertiary-container text-light-on-tertiary-container'
                }`}
              >
                {syncingOffline ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : isOffline ? (
                  <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <span className="w-2 h-2 rounded-full bg-emerald-verified inline-block" />
                )}
                <span>
                  {syncingOffline
                    ? language === 'hi'
                      ? 'सिंक हो रहा है...'
                      : 'Syncing Queue...'
                    : isOffline
                    ? language === 'hi'
                      ? `ऑफ़लाइन मोड • ${pendingOfflineCount} कतार में`
                      : `Offline Mode • ${pendingOfflineCount} Queued`
                    : language === 'hi'
                    ? 'सिंक • ऑफ़लाइन तैयार'
                    : 'Synced • Offline Ready'}
                </span>
              </button>

              <AuthAccountBadge compact />

              <div className="hidden sm:block">
                <PortalSwitcher active="citizen" />
              </div>
            </div>
          </div>

          {/* Accessibility Controls Row + Desktop Nav */}
          <div className="px-4 md:px-6 pb-2.5 pt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-light-surface-container-low">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleLanguage}
                aria-label="Switch language between English and Hindi"
                className="min-h-[36px] px-3 py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface text-sm font-semibold inline-flex items-center gap-1.5 transition-colors duration-150 hover:bg-light-primary-container whitespace-nowrap shrink-0"
              >
                <Languages className="w-4 h-4 text-light-primary" aria-hidden="true" />
                <span>{language === 'hi' ? 'हिंदी | EN' : 'EN | हिंदी'}</span>
              </button>

              {/* Desktop Citizen Section Tabs */}
              <nav
                aria-label="Citizen workspace navigation"
                className="hidden md:flex items-center gap-1 ml-2 pl-3 border-l border-light-outline-variant"
              >
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={item.active ? 'page' : undefined}
                      className={`px-3 py-1.5 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                        item.active
                          ? 'bg-light-primary-container text-light-primary'
                          : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      <span>{language === 'hi' ? item.labelHi : item.labelEn}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="flex items-center gap-2">
              <div className="sm:hidden">
                <PortalSwitcher active="citizen" />
              </div>

              <div
                className="inline-flex items-center rounded-full bg-light-surface-container-low border border-light-outline-variant p-0.5"
                role="group"
                aria-label="Text size"
              >
                <button
                  type="button"
                  onClick={() => setTextScale('sm')}
                  aria-label="Decrease text size"
                  aria-pressed={textScale === 'sm'}
                  className={`min-w-[32px] min-h-[32px] px-2 rounded-full text-xs font-semibold transition-colors ${
                    textScale === 'sm'
                      ? 'bg-light-surface-container-lowest text-light-primary'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-lowest'
                  }`}
                >
                  A-
                </button>
                <button
                  type="button"
                  onClick={() => setTextScale('md')}
                  aria-label="Default text size"
                  aria-pressed={textScale === 'md'}
                  className={`min-w-[32px] min-h-[32px] px-2 rounded-full text-sm font-semibold transition-colors ${
                    textScale === 'md'
                      ? 'bg-light-surface-container-lowest text-light-primary'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-lowest'
                  }`}
                >
                  A
                </button>
                <button
                  type="button"
                  onClick={() => setTextScale('lg')}
                  aria-label="Increase text size"
                  aria-pressed={textScale === 'lg'}
                  className={`min-w-[32px] min-h-[32px] px-2 rounded-full text-sm font-semibold transition-colors ${
                    textScale === 'lg'
                      ? 'bg-light-surface-container-lowest text-light-primary'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-lowest'
                  }`}
                >
                  A+
                </button>
              </div>

              <button
                type="button"
                onClick={toggleHighContrast}
                aria-label="Toggle high contrast mode"
                aria-pressed={highContrast}
                className={`min-w-[36px] min-h-[36px] px-2.5 rounded-full border text-xs font-semibold inline-flex items-center justify-center transition-colors ${
                  highContrast
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface hover:bg-light-primary-container'
                }`}
              >
                <Contrast className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 md:px-6 py-5 md:py-6 pb-24 md:pb-10">
        {children}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-light-surface-container-lowest border-t border-light-outline-variant px-2 py-1"
      >
        <div className="grid grid-cols-4 gap-1 max-w-md mx-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? 'page' : undefined}
                className={`min-h-[50px] rounded-xl flex flex-col items-center justify-center gap-0.5 px-1 py-1 transition-colors ${
                  item.active
                    ? 'bg-light-primary-container text-light-primary'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[11px] font-semibold text-center leading-tight whitespace-nowrap">
                  {language === 'hi' ? item.labelHi : item.labelEn}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
