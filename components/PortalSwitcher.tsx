'use client';

import Link from 'next/link';
import { Lock } from 'lucide-react';
import { useAdminAccess } from '@/context/AdminAccessContext';
import { PortalView } from '@/lib/types';

export function PortalSwitcher({ active }: { active: PortalView }) {
  const { adminUnlocked, lockAdmin } = useAdminAccess();

  if (!adminUnlocked) {
    return null;
  }

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      <div
        className="inline-flex items-center rounded-md bg-light-surface-container-low border border-light-outline-variant p-1 shrink-0"
        role="group"
        aria-label="Portal role switcher"
      >
        <Link
          href="/"
          aria-current={active === 'citizen' ? 'page' : undefined}
          className={`px-3 py-1.5 rounded-[6px] text-sm font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 ${
            active === 'citizen'
              ? 'bg-light-primary text-light-on-primary'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          Citizen
        </Link>
        <Link
          href="/officer"
          aria-current={active === 'officer' ? 'page' : undefined}
          className={`px-3 py-1.5 rounded-[6px] text-sm font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 ${
            active === 'officer'
              ? 'bg-light-primary text-light-on-primary'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          Officer
        </Link>
        <Link
          href="/ledger"
          aria-current={active === 'ledger' ? 'page' : undefined}
          className={`px-3 py-1.5 rounded-[6px] text-sm font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 ${
            active === 'ledger'
              ? 'bg-light-primary text-light-on-primary'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          Public Ledger
        </Link>
      </div>

      <button
        type="button"
        onClick={lockAdmin}
        title="Lock Admin & Hide Officer/Ledger Portals"
        aria-label="Lock Admin Access"
        className="min-h-[38px] px-2.5 py-1.5 rounded-md bg-light-error-container/75 border border-light-error/30 text-light-on-error-container text-xs font-semibold inline-flex items-center gap-1 hover:bg-light-error-container transition-colors whitespace-nowrap shrink-0"
      >
        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="hidden lg:inline">Lock</span>
      </button>
    </div>
  );
}
