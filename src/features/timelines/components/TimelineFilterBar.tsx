import { DatePicker } from 'antd';
import type { Dayjs } from 'dayjs';
import {
  Calendar,
  FileCheck,
  Filter,
  FlaskConical,
  FolderOpen,
  LayoutList,
  type LucideIcon,
  Pill,
  ScrollText,
  Stethoscope,
} from 'lucide-react';
import React from 'react';

import type { TimelineFilterType } from '../types/patientTimelines';

const { RangePicker } = DatePicker;

interface TimelineFilterBarProps {
  selectedType: TimelineFilterType;
  onSelectType: (type: TimelineFilterType) => void;
  selectedYear: string;
  onSelectYear: (year: string) => void;
  dateRange: [Dayjs | null, Dayjs | null] | null;
  onDateRangeChange: (dates: [Dayjs | null, Dayjs | null] | null) => void;
  totalEvents: number;
}

const CATEGORY_ITEMS: { type: TimelineFilterType; label: string; icon: LucideIcon }[] = [
  { type: 'All', label: 'All Events', icon: LayoutList },
  { type: 'Consultations', label: 'Consultations', icon: Stethoscope },
  { type: 'Medicines', label: 'Medicines', icon: Pill },
  { type: 'Prescriptions', label: 'Prescriptions', icon: ScrollText },
  { type: 'Investigations', label: 'Investigations', icon: FlaskConical },
  { type: 'Reports', label: 'Lab Reports', icon: FileCheck },
  { type: 'Records', label: 'Records', icon: FolderOpen },
];

const PERIOD_YEARS = ['All', '2026', '2025', '2024'];

export const TimelineFilterBar: React.FC<TimelineFilterBarProps> = ({
  selectedType,
  onSelectType,
  selectedYear,
  onSelectYear,
  dateRange,
  onDateRangeChange,
  totalEvents,
}) => {
  return (
    <div className="bg-white rounded-lg border border-slate-200 shadow-2xs px-3 sm:px-3.5 py-2 space-y-2">
      {/* Category Pills Row - Compact */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <Filter className="w-3 h-3 text-teal-700" />
            Filter by Event Category
          </span>
          <span className="text-[11px] font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md ring-1 ring-inset ring-teal-200/70 leading-tight tabular-nums">
            {totalEvents} {totalEvents === 1 ? 'event' : 'events'} found
          </span>
        </div>

        <div className="flex flex-wrap gap-1">
          {CATEGORY_ITEMS.map((item) => {
            const isSelected = selectedType === item.type;
            const Icon = item.icon;
            return (
              <button
                key={item.type}
                type="button"
                onClick={() => onSelectType(item.type)}
                aria-pressed={isSelected}
                className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11.5px] font-medium border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600 ${isSelected
                    ? 'bg-teal-700 border-teal-700 text-white shadow-2xs font-semibold'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-teal-300 hover:text-teal-800 hover:bg-teal-50/50'
                  }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-slate-400'}`} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Period / Year Selector Row - Slim */}
      <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <Calendar className="w-3 h-3 text-slate-400" />
            Period:
          </span>
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-slate-100 ring-1 ring-inset ring-slate-200/70">
            {PERIOD_YEARS.map((yr) => {
              const isYrSelected = selectedYear === yr && !dateRange;
              return (
                <button
                  key={yr}
                  type="button"
                  onClick={() => {
                    onDateRangeChange(null);
                    onSelectYear(yr);
                  }}
                  aria-pressed={isYrSelected}
                  className={`px-2.5 h-6 rounded text-[11px] font-medium tabular-nums transition-colors cursor-pointer ${isYrSelected
                      ? 'bg-white text-teal-800 font-semibold shadow-2xs ring-1 ring-teal-200'
                      : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                  {yr}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Date Range Picker */}
        <div className="flex items-center gap-1.5">
          {/* <span className="text-[11px] text-slate-400">or custom range</span> */}
          <RangePicker
            size="small"
            value={dateRange}
            onChange={(dates) => {
              if (dates?.[0] && dates?.[1]) {
                onDateRangeChange([dates[0], dates[1]]);
                onSelectYear('All');
              } else {
                onDateRangeChange(null);
              }
            }}
            className="text-[11px] !h-7 !rounded-md"
          />
        </div>
      </div>
    </div>
  );
};

