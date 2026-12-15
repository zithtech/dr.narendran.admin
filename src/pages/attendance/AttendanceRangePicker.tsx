import { ConfigProvider, DatePicker } from 'antd';
import dayjs from 'dayjs';

import { type AttendanceRange, rangePresets, toRange } from './attendanceRange';

/** Same teal as `.ui-theme-teal`: the calendar opens outside the page's themed panel. */
const TEAL_THEME = { token: { colorPrimary: '#0f766e' } };

/** The From and To day of the attendance page; the same day twice shows one day. */
export function AttendanceRangePicker({
  value,
  onChange,
}: {
  value: AttendanceRange;
  onChange: (range: AttendanceRange) => void;
}) {
  return (
    <ConfigProvider theme={TEAL_THEME}>
      <DatePicker.RangePicker
        value={[dayjs(value.from), dayjs(value.to)]}
        onChange={(days) => {
          if (days?.[0] && days[1]) onChange(toRange(days[0], days[1]));
        }}
        presets={rangePresets()}
        format="DD MMM YYYY"
        allowClear={false}
        inputReadOnly
        placeholder={['From', 'To']}
        aria-label="Attendance dates"
        className="attendance-range h-8 w-56 shrink-0 rounded-lg border-slate-200 text-xs"
        classNames={{ popup: { root: 'attendance-range-popup' } }}
      />
    </ConfigProvider>
  );
}
