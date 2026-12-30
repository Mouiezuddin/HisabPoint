import { useState, useCallback, useRef, useEffect } from 'react';
import { getErrorMessage } from '../utils/format';

/**
 * Match desktop viewport (>= breakpoint px) so mobile devices avoid mounting
 * duplicate hidden desktop tables alongside mobile card lists.
 */
export function useIsDesktop(breakpoint = 768): boolean {
  const getMatches = () => {
    if (typeof window === 'undefined') return false;
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia(`(min-width: ${breakpoint}px)`).matches;
    }
    return window.innerWidth >= breakpoint;
  };

  const [isDesktop, setIsDesktop] = useState<boolean>(getMatches);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(`(min-width: ${breakpoint}px)`);
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [breakpoint]);

  return isDesktop;
}

/**
 * Debounce a callback — useful for search inputs.
 */
export function useDebounce<T extends (...args: Parameters<T>) => void>(fn: T, delay: number): T {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  return useCallback(
    ((...args: Parameters<T>) => {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => fn(...args), delay);
    }) as T,
    [fn, delay]
  );
}

/**
 * Manage a boolean loading / error state for async operations.
 */
export function useAsyncState() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async <T>(fn: () => Promise<T>): Promise<T | null> => {
    setLoading(true);
    setError(null);
    try {
      const result = await fn();
      return result;
    } catch (err) {
      setError(getErrorMessage(err));
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, error, setError, run };
}
