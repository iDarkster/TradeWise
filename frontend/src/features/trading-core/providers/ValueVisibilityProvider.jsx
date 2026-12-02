import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../adapters/useAuth.js';
import { ValueVisibilityContext, valueVisibilityKey } from './value-visibility-context.js';

/**
 * Non-sensitive preference: whether ₹ amounts are masked. Stored per user so
 * two accounts on one browser never share the setting.
 */
function readHidden(userId) {
  try {
    return window.localStorage?.getItem(valueVisibilityKey(userId)) === 'true';
  } catch {
    return false;
  }
}

function writeHidden(userId, hidden) {
  try {
    window.localStorage?.setItem(valueVisibilityKey(userId), hidden ? 'true' : 'false');
  } catch {
    // Storage can be unavailable (private mode); masking still works in memory.
  }
}

export function ValueVisibilityProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [hidden, setHiddenState] = useState(() => readHidden(userId));

  // Signing in or switching accounts picks up that account's preference.
  useEffect(() => {
    setHiddenState(readHidden(userId));
  }, [userId]);

  const setHidden = useCallback(
    (next) => {
      setHiddenState(next);
      writeHidden(userId, next);
    },
    [userId],
  );

  const toggle = useCallback(() => {
    setHidden(!hidden);
  }, [hidden, setHidden]);

  const value = useMemo(() => ({ hidden, toggle, setHidden }), [hidden, toggle, setHidden]);

  return (
    <ValueVisibilityContext.Provider value={value}>{children}</ValueVisibilityContext.Provider>
  );
}
