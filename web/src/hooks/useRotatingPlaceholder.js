import { useEffect, useState } from 'react';

/**
 * Cycles through an array of placeholder suggestions so search bars and AI
 * prompt inputs continuously show users the breadth of what they can ask or create.
 * Automatically pauses when the input already has text or when reduced motion is enabled.
 */
export function useRotatingPlaceholder(suggestions = [], { intervalMs = 3400, paused = false } = {}) {
  const list = Array.isArray(suggestions) && suggestions.length > 0 ? suggestions : [''];
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (paused || list.length <= 1) return undefined;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;

    const timer = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % list.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [list.length, intervalMs, paused]);

  return list[idx % list.length] || '';
}
