import { BookOpen, LifeBuoy, type LucideIcon, MessageSquare, Stethoscope } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { cx } from '../../../components/ui/primitives';
import type { SupportAudience } from '../lib/supportLabels';

export type SupportSection = 'tickets' | 'kb';

const SECTIONS: { id: SupportSection; label: string; icon: LucideIcon }[] = [
  { id: 'tickets', label: 'Tickets Queue', icon: MessageSquare },
  { id: 'kb', label: 'Knowledge Base & FAQs', icon: BookOpen },
];

const AUDIENCES: { id: SupportAudience; label: string; icon?: LucideIcon }[] = [
  { id: 'DOCTOR', label: 'Doctor Support', icon: Stethoscope },
  { id: 'PATIENT', label: 'Patient Support', icon: LifeBuoy },
  { id: 'ALL', label: 'All Tickets' },
];

export interface SupportNavProps {
  section: SupportSection;
  onSectionChange: (section: SupportSection) => void;
  audience: SupportAudience;
  onAudienceChange: (audience: SupportAudience) => void;
  /** The choice just clicked. The list starts afresh, so its button has to get the focus back. */
  focused: SupportSection | SupportAudience | null;
}

/** The row under the title: the two lists of a support page, and whose tickets they show. */
export function SupportNav({
  section,
  onSectionChange,
  audience,
  onAudienceChange,
  focused,
}: SupportNavProps) {
  const focusedButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    focusedButton.current?.focus();
  }, []);

  return (
    <div className="ui-scroll-x flex shrink-0 items-center justify-between gap-4 border-b border-slate-100 px-2.5">
      <div role="group" aria-label="Support sections" className="flex shrink-0 gap-1">
        {SECTIONS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            ref={focused === id ? focusedButton : undefined}
            type="button"
            aria-pressed={section === id}
            onClick={() => onSectionChange(id)}
            className={cx(
              'ui-tap inline-flex h-9 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 text-xs font-semibold whitespace-nowrap transition-colors',
              section === id
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800',
            )}
          >
            <Icon size={13} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <div
        role="group"
        aria-label="Show tickets of"
        className="my-1 flex shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-0.5"
      >
        {AUDIENCES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            ref={focused === id ? focusedButton : undefined}
            type="button"
            aria-pressed={audience === id}
            onClick={() => onAudienceChange(id)}
            className={cx(
              'ui-tap inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-[11px] font-semibold whitespace-nowrap transition-colors',
              audience === id
                ? 'bg-white text-blue-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900',
            )}
          >
            {Icon && <Icon size={12} aria-hidden="true" />}
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
