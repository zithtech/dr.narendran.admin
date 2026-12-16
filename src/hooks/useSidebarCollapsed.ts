import { useCallback, useState } from 'react';

const STORAGE_KEY = 'hmsSidebarCollapsed';

/** Whether the desktop sidebar is reduced to icons; remembered in this browser. */
export function useSidebarCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(STORAGE_KEY) === '1');

  const toggle = useCallback(() => {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
  }, [collapsed]);

  return [collapsed, toggle];
}
