'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { isAdminUnlockShortcut } from '@/src/lib/adminShortcut';

const ADMIN_STORAGE_KEY = 'jansetu_admin_unlocked';

interface AdminAccessContextValue {
  adminUnlocked: boolean;
  hydrated: boolean;
  vaultOpen: boolean;
  openVault: () => void;
  closeVault: () => void;
  unlockAdmin: () => void;
  lockAdmin: () => void;
}

const AdminAccessContext = createContext<AdminAccessContextValue | undefined>(
  undefined
);

export function AdminAccessProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const stored = window.sessionStorage.getItem(ADMIN_STORAGE_KEY);
        if (stored === '1') {
          setAdminUnlocked(true);
        }
      } catch {
        // Ignore storage errors
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAdminUnlockShortcut(e)) {
        e.preventDefault();
        e.stopPropagation();
        setVaultOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, []);

  const openVault = useCallback(() => setVaultOpen(true), []);
  const closeVault = useCallback(() => setVaultOpen(false), []);

  const unlockAdmin = useCallback(() => {
    setAdminUnlocked(true);
    try {
      window.sessionStorage.setItem(ADMIN_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const lockAdmin = useCallback(() => {
    setAdminUnlocked(false);
    setVaultOpen(false);
    try {
      window.sessionStorage.removeItem(ADMIN_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    if (pathname?.startsWith('/officer') || pathname?.startsWith('/ledger')) {
      router.push('/');
    }
  }, [pathname, router]);

  return (
    <AdminAccessContext.Provider
      value={{
        adminUnlocked,
        hydrated,
        vaultOpen,
        openVault,
        closeVault,
        unlockAdmin,
        lockAdmin,
      }}
    >
      {children}
    </AdminAccessContext.Provider>
  );
}

export function useAdminAccess() {
  const ctx = useContext(AdminAccessContext);
  if (!ctx) {
    throw new Error('useAdminAccess must be used inside AdminAccessProvider');
  }
  return ctx;
}
