'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  KeyRound,
  Landmark,
  Lock,
  LogIn,
  Scale,
  ShieldCheck,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import { useAdminAccess } from '@/context/AdminAccessContext';
import { useAuth } from '@/context/AuthContext';

export function AdminSecretModal() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    adminUnlocked,
    vaultOpen,
    closeVault,
    unlockAdmin,
    lockAdmin,
  } = useAdminAccess();
  const { user, isAdmin, signingIn, signInWithGoogle } = useAuth();

  useEffect(() => {
    if (!vaultOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeVault();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [vaultOpen, closeVault]);

  const handleNavigate = (href: string) => {
    closeVault();
    router.push(href);
  };

  const handleUnlock = () => {
    unlockAdmin();
    if (pathname?.startsWith('/officer') || pathname?.startsWith('/ledger')) {
      closeVault();
    }
  };

  return (
    <AnimatePresence>
      {vaultOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-vault-title"
          className="print:hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <motion.div
            key="admin-vault-card"
            initial={{ opacity: 1, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.14 }}
            className="w-full max-w-lg rounded-2xl bg-white border border-light-outline-variant shadow-2xl overflow-hidden flex flex-col"
          >
            {/* 2px Indian Tricolor Accent */}
            <div className="grid grid-cols-3 h-0.5 w-full" aria-hidden="true">
              <div className="bg-tricolor-saffron" />
              <div className="bg-tricolor-white" />
              <div className="bg-tricolor-green" />
            </div>

            {/* Header */}
            <div className="px-5 py-4 bg-light-primary text-light-on-primary flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-light-on-primary/15 text-light-on-primary inline-flex items-center justify-center shrink-0">
                  {adminUnlocked ? (
                    <Unlock className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <KeyRound className="w-5 h-5" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <h2
                    id="admin-vault-title"
                    className="text-base font-bold leading-tight truncate"
                  >
                    JanSetu Admin Clearance Vault
                  </h2>
                  <p className="text-xs text-light-inverse-primary truncate">
                    {adminUnlocked
                      ? 'Officer Command & Public Audit Ledger Unlocked'
                      : 'Restricted Governance Controls • Hidden Citizen Mode'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeVault}
                aria-label="Close Admin Clearance Vault"
                className="p-1.5 rounded-lg text-light-on-primary/85 hover:bg-light-on-primary/15"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 flex flex-col gap-4">
              {/* Identity Check Strip */}
              <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isAdmin ? (
                    <ShieldCheck
                      className="w-5 h-5 text-emerald-verified shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <UserCheck
                      className="w-5 h-5 text-light-primary shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-light-on-surface truncate">
                      {user
                        ? user.displayName || user.email
                        : 'Session Clearance Mode'}
                    </p>
                    <p className="text-[11px] text-light-on-surface-variant truncate">
                      {isAdmin
                        ? 'Authorized Officer Admin verified via Google Sign-In'
                        : 'Optional: Link Google Officer account or unlock this session directly'}
                    </p>
                  </div>
                </div>
                {!user && (
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void signInWithGoogle()}
                    className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-xs font-semibold text-light-primary hover:bg-light-primary-container inline-flex items-center gap-1.5 shrink-0"
                  >
                    <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{signingIn ? 'Signing in...' : 'Google Sign-In'}</span>
                  </button>
                )}
              </div>

              {!adminUnlocked ? (
                <div className="flex flex-col gap-3">
                  <div className="rounded-xl bg-light-primary-container/50 border border-light-primary/20 p-3.5 text-xs text-light-on-primary-container leading-relaxed">
                    Unlocking reveals the <strong>Officer Command Center</strong> (SRA Audits, EXIF Forensics, Policy Rule Diff, Systemic Brief) and the <strong>Public Transparency Ledger</strong> (GRAI Scorecard, SHA-256 Verifier, Spatial Map).
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={closeVault}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-light-outline-variant bg-light-surface-container-low text-sm font-semibold text-light-on-surface hover:bg-light-surface-container"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      autoFocus
                      onClick={handleUnlock}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-light-primary text-light-on-primary text-sm font-semibold inline-flex items-center gap-2 hover:bg-light-on-primary-container transition-colors"
                    >
                      <Unlock className="w-4 h-4" aria-hidden="true" />
                      <span>Unlock Officer &amp; Public Ledger</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      autoFocus
                      onClick={() => handleNavigate('/officer')}
                      className="rounded-xl border border-light-outline-variant bg-light-surface-container-low hover:bg-light-primary-container hover:border-light-primary p-3.5 text-left flex flex-col justify-between gap-2 transition-colors group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="w-8 h-8 rounded-lg bg-light-primary text-light-on-primary inline-flex items-center justify-center">
                          <Scale className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <ArrowRight
                          className="w-4 h-4 text-light-on-surface-variant group-hover:text-light-primary transition-colors"
                          aria-hidden="true"
                        />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-light-on-surface">
                          Officer Command Center
                        </p>
                        <p className="text-[11px] text-light-on-surface-variant mt-0.5">
                          SRA Audit, EXIF GPS, Escalations &amp; GO Rule Diff
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleNavigate('/ledger')}
                      className="rounded-xl border border-light-outline-variant bg-light-surface-container-low hover:bg-light-primary-container hover:border-light-primary p-3.5 text-left flex flex-col justify-between gap-2 transition-colors group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="w-8 h-8 rounded-lg bg-light-tertiary text-light-on-tertiary inline-flex items-center justify-center">
                          <Landmark className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <ArrowRight
                          className="w-4 h-4 text-light-on-surface-variant group-hover:text-light-primary transition-colors"
                          aria-hidden="true"
                        />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-light-on-surface">
                          Public Transparency Ledger
                        </p>
                        <p className="text-[11px] text-light-on-surface-variant mt-0.5">
                          8-Ward GRAI Scorecard, Map &amp; SHA-256 Audit
                        </p>
                      </div>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant">
                    <button
                      type="button"
                      onClick={() => handleNavigate('/')}
                      className="text-xs font-semibold text-light-primary hover:underline"
                    >
                      Return to Citizen Home
                    </button>
                    <button
                      type="button"
                      onClick={lockAdmin}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-light-error-container text-light-on-error-container border border-light-error/30 text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity"
                    >
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Lock Admin &amp; Hide Portals</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
