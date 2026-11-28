export function isAdminUnlockShortcut(e: {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey?: boolean;
  key: string;
  code?: string;
}): boolean {
  const hasPrimaryModifier = Boolean(e.ctrlKey || e.metaKey);
  if (!hasPrimaryModifier || !e.shiftKey || e.altKey) {
    return false;
  }
  return e.key.toLowerCase() === 'a' || e.code === 'KeyA';
}
