import dayjs, { type Dayjs } from 'dayjs';

/** The days the attendance page shows, both included, as YYYY-MM-DD. */
export interface AttendanceRange {
  from: string;
  to: string;
}

const DAY = 'YYYY-MM-DD';

export const toRange = (from: Dayjs, to: Dayjs): AttendanceRange => ({
  from: from.format(DAY),
  to: to.format(DAY),
});

export const todayRange = () => toRange(dayjs(), dayjs());

export const isOneDay = (r: AttendanceRange) => r.from === r.to;

/** Days of the range that have started: upcoming days can't have attendance yet. */
export function elapsedDays({ from, to }: AttendanceRange): number {
  const today = dayjs().format(DAY);
  const last = to < today ? to : today;
  return last < from ? 0 : dayjs(last).diff(dayjs(from), 'day') + 1;
}

export const includesToday = ({ from, to }: AttendanceRange) => {
  const today = dayjs().format(DAY);
  return from <= today && today <= to;
};

export const exportFileName = (r: AttendanceRange) =>
  isOneDay(r) ? `attendance_report_${r.from}.csv` : `attendance_report_${r.from}_to_${r.to}.csv`;

/** Quick choices beside the calendar. Weeks start on Monday, as the duty rosters do. */
export function rangePresets(): { label: string; value: [Dayjs, Dayjs] }[] {
  const today = dayjs();
  const yesterday = today.subtract(1, 'day');
  const lastMonth = today.subtract(1, 'month');
  return [
    { label: 'Today', value: [today, today] },
    { label: 'Yesterday', value: [yesterday, yesterday] },
    { label: 'This week', value: [today.subtract((today.day() + 6) % 7, 'day'), today] },
    { label: 'Last 7 days', value: [today.subtract(6, 'day'), today] },
    { label: 'This month', value: [today.startOf('month'), today] },
    { label: 'Last month', value: [lastMonth.startOf('month'), lastMonth.endOf('month')] },
  ];
}
