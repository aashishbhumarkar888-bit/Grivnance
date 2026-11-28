'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Landmark, ShieldAlert } from 'lucide-react';
import { useAdminAccess } from '@/context/AdminAccessContext';

export function AdminGateGuard({
  portalName,
  children,
}: {
  portalName: string;
  children: React.ReactNode;
}) {
  const { adminUnlocked, hydrated } = useAdminAccess();

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center text-sm font-semibold text-light-on-surface-variant">
        Verifying clearance...
      </div>
    );
  }

  if (!adminUnlocked) {
    return (
      <div className="min-h-screen bg-light-surface text-light-on-surface flex flex-col">
        <div className="grid grid-cols-3 h-0.5 w-full" aria-hidden="true">
          <div className="bg-tricolor-saffron" />
          <div className="bg-tricolor-white" />
          <div className="bg-tricolor-green" />
        </div>

        <main className="flex-1 flex items-center justify-center p-6">
          <article className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-6 md:p-7 shadow-sm flex flex-col items-center text-center gap-4">
            <span className="w-14 h-14 rounded-2xl bg-light-error-container text-light-on-error-container inline-flex items-center justify-center">
              <ShieldAlert className="w-7 h-7" aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-1.5">
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-light-error">
                403 • Restricted Governance Portal
              </span>
              <h1 className="text-xl font-bold text-light-on-surface">
                {portalName} Locked
              </h1>
              <p className="text-sm text-light-on-surface-variant leading-relaxed">
                Administrative and municipal audit views are hidden from public citizen navigation. Authorized personnel must unlock clearance in this session to proceed.
              </p>
            </div>

            <Link
              href="/"
              className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-light-primary text-light-on-primary text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-on-primary-container transition-colors"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Return to Citizen Portal</span>
            </Link>

            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-light-on-surface-variant pt-1">
              <Landmark className="w-3.5 h-3.5 text-light-primary" aria-hidden="true" />
              <span>JanSetu AI • Digital Public Service</span>
            </div>
          </article>
        </main>
      </div>
    );
  }

  return <>{children}</>;
}
