import { useEffect, useState } from 'react';

/**
 * Whether the app's scroll area (.ui-main) around the element given the returned ref
 * has been scrolled away from the top. A sticky page header uses it to show its
 * card look only while content passes beneath it.
 *
 * The ref is a callback ref: a page that first renders a loading state attaches it
 * later, and the listener follows the element whenever it appears.
 */
export function useMainScrolled<T extends HTMLElement>() {
  const [element, setElement] = useState<T | null>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const area = element?.closest<HTMLElement>('.ui-main');
    if (!area) return undefined;
    const update = () => setScrolled(area.scrollTop > 0);
    // Pick up a scroll position the area already had (e.g. after the loading state).
    const frame = requestAnimationFrame(update);
    area.addEventListener('scroll', update, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      area.removeEventListener('scroll', update);
    };
  }, [element]);

  return [setElement, scrolled] as const;
}
