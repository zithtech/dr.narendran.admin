import { ArrowRight, Eye, type LucideIcon, Pencil } from 'lucide-react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { formatDate, titleCase } from '../../lib/format';
import type { ColumnGroup } from './ColumnsPanel';
import { formatCsvValue } from './CommonTable';
import type { Column } from './DataView';
import { Drawer } from './Drawer';
import { FormDrawerSection } from './FormDrawerParts';
import { cx } from './primitives';
import {
  emailRow,
  phoneRow,
  ProfileDrawer,
  type ProfileRowData,
  ProfileSection,
  type ViewProfile,
} from './ProfileDrawer';

interface Detail {
  id: string;
  label: string;
  value: ReactNode;
}

/** Plain days and date-times read as dates; other values as they are exported. */
function readable(value: string): string {
  return /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(value)
    ? formatDate(value)
    : value;
}

/** What a column says about a row: its separate fields if it has them, else its cell. */
function detailsOf<T>(column: Column<T>, item: T): Detail[] {
  if (column.export === false || column.exportable === false || !column.header.trim()) return [];
  if (!column.exportAs) {
    return [{ id: column.id, label: column.header, value: column.cell(item) }];
  }
  return column.exportAs.map(({ header, value }) => ({
    id: `${column.id}:${header}`,
    label: header,
    value: readable(formatCsvValue(value(item))),
  }));
}

/** What a row's button opens would lie behind this drawer, so the drawer closes first. */
function closingFirst(row: ProfileRowData, onClose: () => void): ProfileRowData {
  const { action } = row;
  if (!action || !('onClick' in action)) return row;
  return {
    ...row,
    action: {
      ...action,
      onClick: () => {
        onClose();
        action.onClick();
      },
    },
  };
}

/** The same for the profile look: no repeat of the header, and contacts that can be used. */
function profileRowsOf<T>(column: Column<T>, item: T, profile: ViewProfile): ProfileRowData[] {
  if (column.viewAs) return column.viewAs(item);
  const inHeader = (value: unknown) =>
    Boolean(value) && (value === profile.name || value === profile.sub);
  if (!column.exportAs && (column.hideable === false || inHeader(column.exportValue?.(item)))) {
    return [];
  }
  // The pill of the table, not the bare word.
  if (column.id === 'status') return [{ label: column.header, value: column.cell(item) }];
  return detailsOf(column, item).flatMap(({ label, value }) => {
    const text = typeof value === 'string' ? value : '';
    if (/^(phone|mobile)( number)?$/i.test(label)) return [phoneRow(text)];
    if (/^email$/i.test(label)) return [emailRow(text)];
    if (/^gender$/i.test(label) && text) return [{ label, value: titleCase(text) }];
    return inHeader(value) ? [] : [{ label, value }];
  });
}

/** Read-only details of one table row, for lists without a details drawer of their own. */
export function RowViewDrawer<T>({
  item,
  name,
  noun,
  icon: Icon,
  columns,
  groups,
  extra,
  profile,
  onClose,
  onEdit,
  open,
}: {
  item: T;
  name: string;
  noun: string;
  icon: LucideIcon;
  columns: Column<T>[];
  groups: ColumnGroup[];
  /** More about the row, under its fields. */
  extra?: ReactNode;
  /** Switches to the profile look. */
  profile?: ViewProfile | undefined;
  onClose: () => void;
  /** Left out when the user may not edit. */
  onEdit?: (() => void) | undefined;
  /** Leads on to the full page of the row. */
  open?: { label: string; onClick: () => void } | undefined;
}) {
  const known = new Set(groups.map((g) => g.id));
  const groupedColumns = [
    ...groups.map((g) => ({
      id: g.id,
      label: g.label,
      columns: columns.filter((c) => c.group === g.id),
    })),
    {
      id: '__other',
      label: groups.length ? 'Other details' : 'Details',
      columns: columns.filter((c) => !c.group || !known.has(c.group)),
    },
  ];

  if (profile) {
    const cards = groupedColumns.map((s) => ({
      ...s,
      // The status leads its card, wherever its column stands in the table.
      rows: [...s.columns]
        .sort((a, b) => Number(b.id === 'status') - Number(a.id === 'status'))
        .flatMap((c) => profileRowsOf(c, item, profile))
        .map((row) => closingFirst(row, onClose)),
    }));
    return createPortal(
      <ProfileDrawer
        open
        onClose={onClose}
        label={`${noun} details`}
        profile={profile}
        footer={
          <>
            <button type="button" className="ui-btn ui-btn-neutral" onClick={onClose}>
              Close
            </button>
            {open && (
              <button
                type="button"
                className={cx('ui-btn', onEdit ? 'ui-btn-neutral' : 'ui-btn-primary')}
                onClick={open.onClick}
              >
                {open.label}
              </button>
            )}
            {onEdit && (
              <button type="button" className="ui-btn ui-btn-primary" onClick={onEdit}>
                Edit {noun}
              </button>
            )}
          </>
        }
      >
        <ProfileSection
          title="Reach out"
          rows={cards.flatMap((s) => s.rows.filter((r) => r.reach))}
        />
        {cards.map((s) => (
          <ProfileSection key={s.id} title={s.label} rows={s.rows.filter((r) => !r.reach)} />
        ))}
        {extra}
      </ProfileDrawer>,
      document.body,
    );
  }

  const sections = groupedColumns
    .map((s) => ({ ...s, details: s.columns.flatMap((c) => detailsOf(c, item)) }))
    .filter((s) => s.details.length > 0);

  return createPortal(
    <Drawer
      open
      onClose={onClose}
      size="lg"
      className="ui-form-drawer row-view-drawer has-soft-hero"
      label={`${noun} details`}
      icon={<Icon size={20} aria-hidden="true" />}
      title={name}
      footer={
        <div className="ui-form-foot-actions ml-auto">
          <button type="button" className="ui-btn ui-btn-subtle" onClick={onClose}>
            Close
          </button>
          {open && (
            <button type="button" className="ui-btn ui-btn-subtle" onClick={open.onClick}>
              {open.label}
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          )}
          {onEdit && (
            <button type="button" className="ui-btn ui-btn-primary" onClick={onEdit}>
              <Pencil size={13} aria-hidden="true" />
              Edit
            </button>
          )}
        </div>
      }
    >
      {sections.map((s) => (
        <FormDrawerSection key={s.id} icon={<Eye size={13} />} title={s.label}>
          <dl className="row-view-list">
            {s.details.map((d) => (
              <div key={d.id}>
                <dt>{d.label}</dt>
                <dd>
                  {d.value === '' || d.value == null ? (
                    <span className="ui-muted">—</span>
                  ) : (
                    d.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </FormDrawerSection>
      ))}
      {extra}
    </Drawer>,
    document.body,
  );
}
