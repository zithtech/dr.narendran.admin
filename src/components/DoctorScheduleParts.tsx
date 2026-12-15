import { ChevronLeft, ChevronRight } from 'lucide-react';

import { headerButtonClass } from './ui/PageHeader';
import { cx } from './ui/primitives';

/** "Previous day | Today | Next day" and the date itself. */
export function DayPicker({
  date,
  isToday,
  onShift,
  onToday,
  onChange,
}: {
  date: string;
  isToday: boolean;
  onShift: (days: number) => void;
  onToday: () => void;
  onChange: (date: string) => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="Schedule date">
      <button
        type="button"
        className={headerButtonClass.icon}
        onClick={() => onShift(-1)}
        title="Previous Day"
        aria-label="Previous day"
      >
        <ChevronLeft size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={cx(
          headerButtonClass.secondary,
          isToday && 'border-blue-200! bg-blue-50! text-blue-700!',
        )}
        onClick={onToday}
        aria-pressed={isToday}
      >
        Today
      </button>
      <button
        type="button"
        className={headerButtonClass.icon}
        onClick={() => onShift(1)}
        title="Next Day"
        aria-label="Next day"
      >
        <ChevronRight size={14} aria-hidden="true" />
      </button>
      <input
        id="doctor-today-date-input"
        type="date"
        value={date}
        // Clearing the field would leave no day to show.
        onChange={(e) => e.target.value && onChange(e.target.value)}
        aria-label="Date"
        className="h-8 w-28 shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-white px-1.5 text-xs font-semibold text-slate-700 shadow-2xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 xl:w-32 xl:px-2"
      />
    </div>
  );
}
