import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { cx } from '../components/ui/primitives';

interface PatientTabsProps<Key extends string> {
  tabs: { key: Key; label: string; count?: number }[];
  active: Key;
  onSelect: (key: Key) => void;
}

/**
 * The record's tabs, spread over the full width. When they do not all fit, an arrow at each
 * end scrolls the row; an arrow is disabled once there is nothing more on its side.
 */
export function PatientTabs<Key extends string>({ tabs, active, onSelect }: PatientTabsProps<Key>) {
  const barRef = useRef<HTMLElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  useEffect(() => {
    const bar = barRef.current;
    const row = rowRef.current;
    if (!bar || !row) return undefined;

    const measure = () => {
      // Compared with the whole bar, not the row: the arrows themselves make the row narrower.
      setOverflows(row.scrollWidth > bar.clientWidth + 1);
      setAtStart(row.scrollLeft <= 1);
      setAtEnd(row.scrollLeft + row.clientWidth >= row.scrollWidth - 1);
    };
    measure();
    row.addEventListener('scroll', measure, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    // The tabs are watched too, because a count that grows makes its tab wider.
    [bar, row, ...row.children].forEach((element) => observer?.observe(element));
    return () => {
      row.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, []);

  // Keep the open tab in view, in the middle where possible.
  useEffect(() => {
    const row = rowRef.current;
    const tab = row?.querySelector<HTMLElement>('.is-active');
    if (row && tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [active, overflows]);

  const scroll = (direction: -1 | 1) => {
    const row = rowRef.current;
    if (row) row.scrollLeft += direction * row.clientWidth * 0.6;
  };

  return (
    <nav ref={barRef} className="patient-tabs-bar" aria-label="Patient record sections">
      {overflows && (
        <button
          type="button"
          className="patient-tabs-arrow"
          onClick={() => scroll(-1)}
          disabled={atStart}
          title="Scroll tabs left"
          aria-label="Scroll tabs left"
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
      )}
      <div ref={rowRef} className="patient-tabs-row">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={cx('patient-tab-btn', active === tab.key && 'is-active')}
            aria-current={active === tab.key ? 'true' : undefined}
            onClick={() => onSelect(tab.key)}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && <span className="patient-tab-count">{tab.count}</span>}
          </button>
        ))}
      </div>
      {overflows && (
        <button
          type="button"
          className="patient-tabs-arrow"
          onClick={() => scroll(1)}
          disabled={atEnd}
          title="Scroll tabs right"
          aria-label="Scroll tabs right"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      )}
    </nav>
  );
}
