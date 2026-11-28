'use client';

import React from 'react';
import { LogIn, LogOut, ShieldCheck, UserCheck, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

export function AuthAccountBadge({
  compact = false,
}: {
  compact?: boolean;
}) {
  const {
    user,
    loading,
    signingIn,
    authError,
    isAdmin,
    signInWithGoogle,
    signOut,
    clearAuthError,
  } = useAuth();

  if (loading) {
    return (
      <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-light-surface-container-low border border-light-outline-variant text-xs font-semibold text-light-on-surface-variant">
        Auth...
      </span>
    );
  }

  return (
    <div className="relative inline-flex items-center gap-2">
      {user ? (
        <div className="inline-flex items-center gap-2 rounded-lg bg-light-surface-container-low border border-light-outline-variant px-2.5 py-1">
          <span className="w-6 h-6 rounded-full bg-light-primary text-light-on-primary text-[11px] font-bold inline-flex items-center justify-center shrink-0">
            {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
          </span>
          <div className="flex flex-col min-w-0 max-w-[140px]">
            <span className="text-xs font-semibold text-light-on-surface truncate leading-tight">
              {user.displayName || user.email}
            </span>
            {!compact && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-light-tertiary leading-tight">
                {isAdmin ? (
                  <>
                    <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Officer Admin</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Verified Citizen</span>
                  </>
                )}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            aria-label="Sign out of Google account"
            title="Sign out"
            className="p-1 rounded-md text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-error transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={signingIn}
          onClick={() => void signInWithGoogle()}
          className="min-h-[34px] px-3 py-1.5 rounded-lg bg-light-surface-container-low border border-light-outline-variant text-xs font-semibold text-light-primary hover:bg-light-primary-container inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-60"
        >
          <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{signingIn ? 'Signing in...' : 'Google Sign-In'}</span>
        </button>
      )}

      {authError && (
        <div
          role="alert"
          className="absolute right-0 top-full mt-1.5 z-50 w-72 rounded-xl bg-light-error-container border border-light-error/30 text-light-on-error-container p-2.5 text-xs font-semibold shadow-md flex items-start justify-between gap-2"
        >
          <span>{authError}</span>
          <button
            type="button"
            onClick={clearAuthError}
            aria-label="Dismiss sign-in error"
            className="p-0.5 rounded hover:bg-black/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
