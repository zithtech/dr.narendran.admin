import { SearchableSelect } from '../../../components/ui/SearchableSelect';

/**
 * The filter that the stats cards also set. It stands in the toolbar, and on phones, where
 * the search needs that room, in a row of its own: render one of each placement.
 */
export function QuickSelect<V extends string>({
  placement,
  label,
  allLabel,
  labels,
  value,
  onChange,
}: {
  placement: 'toolbar' | 'phone';
  /** Accessible name, e.g. "Ticket status". */
  label: string;
  allLabel: string;
  labels: Record<V, string>;
  value: V | '';
  onChange: (value: V | '') => void;
}) {
  return (
    <div
      className={
        placement === 'toolbar'
          ? 'w-32 shrink-0 max-md:hidden 2xl:w-40'
          : 'shrink-0 px-2.5 pt-2 md:hidden'
      }
    >
      <SearchableSelect
        size="sm"
        variant="default"
        aria-label={label}
        searchable={false}
        value={value}
        onChange={(next) => onChange(next as V | '')}
        placeholder={allLabel}
        options={[
          { value: '', label: allLabel },
          ...Object.entries<string>(labels).map(([option, text]) => ({
            value: option,
            label: text,
          })),
        ]}
      />
    </div>
  );
}
