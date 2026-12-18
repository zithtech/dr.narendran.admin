import { type ReactNode, useId, useState } from 'react';

import { panelActionClass, panelCheckClass, ToolbarPanel } from './ToolbarPanel';

export interface FilterSection {
  id: string;
  label: string;
  description: string;
  options: { value: string; label: string; count?: number | null }[];
  selected: string[];
  /** True: any number of options (checkboxes). False: exactly one (radio buttons). */
  multiple: boolean;
  onChange: (selected: string[]) => void;
  /** Beside the name in the list on the left, e.g. "1/4". */
  count?: string | undefined;
  /** Extra controls under the options, e.g. a date range. */
  extra?: ReactNode;
}

export function FiltersPanel({
  title,
  subtitle,
  sections,
  activeCount,
  applyLabel,
  onApply,
  onReset,
  summary,
}: {
  title: string;
  subtitle: string;
  sections: FilterSection[];
  activeCount: number;
  /** Filters apply at once; this button only closes the panel. */
  applyLabel: string;
  onApply: () => void;
  onReset: () => void;
  summary: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const [sectionId, setSectionId] = useState(sections[0]?.id ?? '');
  const name = useId();

  const q = query.trim().toLowerCase();
  const current = sections.find((s) => s.id === sectionId) ?? sections[0];
  const listed = q
    ? sections
        .map((s) => ({
          ...s,
          extra: undefined,
          options: s.label.toLowerCase().includes(q)
            ? s.options
            : s.options.filter((o) => o.label.toLowerCase().includes(q)),
        }))
        .filter((s) => s.options.length > 0)
    : current
      ? [current]
      : [];

  return (
    <ToolbarPanel
      sideBySide
      title={title}
      subtitle={subtitle}
      action={
        <button type="button" className={panelActionClass} onClick={onApply}>
          {applyLabel}
        </button>
      }
      query={query}
      onQueryChange={setQuery}
      searchPlaceholder="Find a filter"
      groups={sections.map((s) => ({ id: s.id, label: s.label, count: s.count }))}
      activeGroup={q ? null : (current?.id ?? null)}
      onGroupChange={(id) => {
        setSectionId(id);
        setQuery('');
      }}
      resetLabel="Reset filters"
      onReset={onReset}
      canReset={activeCount > 0}
      footer={
        <>
          <span>
            {activeCount === 0
              ? 'No filters applied'
              : `${activeCount} ${activeCount === 1 ? 'filter' : 'filters'} applied`}
          </span>
          <span>{summary}</span>
        </>
      }
    >
      <div className="flex flex-col gap-3" data-testid="data-view-filter-content">
        {listed.map((s) => (
          <fieldset key={s.id} className="m-0 min-w-0 border-0 p-0">
            <legend className="w-full px-1.5 pb-1.5">
              <span className="block text-xs font-semibold text-slate-900">{s.label}</span>
              <span className="block text-[11px] text-slate-500">{s.description}</span>
            </legend>
            {s.options.map((o) => (
              <label
                key={o.value}
                className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-xs text-slate-800 hover:bg-slate-50"
              >
                <input
                  type={s.multiple ? 'checkbox' : 'radio'}
                  name={`${name}-${s.id}`}
                  className={panelCheckClass}
                  checked={s.selected.includes(o.value)}
                  onChange={(e) => {
                    if (!s.multiple) s.onChange([o.value]);
                    else if (e.target.checked) s.onChange([...s.selected, o.value]);
                    else s.onChange(s.selected.filter((v) => v !== o.value));
                  }}
                />
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {typeof o.count === 'number' && (
                  <span className="text-[11px] text-slate-500 tabular-nums" aria-hidden="true">
                    {o.count}
                  </span>
                )}
              </label>
            ))}
            {s.extra}
          </fieldset>
        ))}
        {listed.length === 0 && (
          <p className="px-2 py-6 text-center text-xs text-slate-500">No matching filters</p>
        )}
      </div>
    </ToolbarPanel>
  );
}
