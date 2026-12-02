/** True on Apple platforms, where the search shortcut is ⌘K instead of Ctrl K. */
export function isMacPlatform() {
  if (typeof navigator === 'undefined') return false;
  const platform = navigator.userAgentData?.platform ?? navigator.platform ?? '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

export function searchShortcutLabel() {
  return isMacPlatform() ? '⌘K' : 'Ctrl K';
}
