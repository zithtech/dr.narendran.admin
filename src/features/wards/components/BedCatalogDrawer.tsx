import { App } from 'antd';
import {
  ArrowLeft,
  BedDouble,
  CheckCircle2,
  CircleOff,
  DoorOpen,
  FileText,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Search,
  Shapes,
  Tags,
  Trash2,
} from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';

import {
  FormDrawerField,
  FormDrawerSection,
  FormDrawerTitle,
  FormStatusCards,
} from '../../../components/ui/FormDrawerParts';
import { Modal } from '../../../components/ui/Modal';
import { Alert, Badge, cx } from '../../../components/ui/primitives';
import { type StatItem, StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import api from '../../../utils/api';
import { getErrorMessage } from '../../../utils/errors';
import { type ActiveStatus, type CatalogEntry, ROOM_TYPES, type RoomType } from '../types';
import { useOptions } from '../useOptions';

const KINDS = {
  types: {
    endpoint: 'bed-types',
    title: 'Bed types',
    noun: 'bed type',
    subtitle:
      'The kinds of bed a hospital has, the room types each is used in and the tags its beds can carry.',
    icon: Shapes,
    example: 'e.g. Pediatric',
    descriptionExample: 'e.g. Smaller beds with side rails',
    emptyHint: 'Add the kinds of bed your hospital has, such as Pediatric or Bariatric.',
  },
  tags: {
    endpoint: 'bed-tags',
    title: 'Bed tags',
    noun: 'bed tag',
    subtitle:
      'Features a bed can have, such as oxygen or a ventilator. A bed can have several. Which bed types use a tag is set under Bed types.',
    icon: Tags,
    example: 'e.g. Ventilator',
    descriptionExample: 'e.g. Piped oxygen at the bedside',
    emptyHint: 'Add the features a bed can have, such as Oxygen or Ventilator.',
  },
} as const;

type Filter = 'all' | 'active' | 'inactive' | 'unused';

interface Draft {
  id: string | null;
  name: string;
  description: string;
  status: ActiveStatus;
  /** Bed types only. */
  room_types: RoomType[];
  tag_ids: string[];
}

const blank: Draft = {
  id: null,
  name: '',
  description: '',
  status: 'Active',
  room_types: [...ROOM_TYPES],
  tag_ids: [],
};

const draftOf = (entry: CatalogEntry): Draft => ({
  id: entry.id,
  name: entry.name,
  description: entry.description ?? '',
  status: entry.status,
  room_types: entry.room_types ?? [...ROOM_TYPES],
  tag_ids: entry.tag_ids ?? [],
});

const toggle = <T,>(list: T[], value: T) =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

const bedsText = (n: number) => `${n} bed${n === 1 ? '' : 's'}`;

const ICON_BUTTON =
  'ui-tap inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-slate-500 transition-colors';

/** Chip toggles for picking several values. */
function ChipGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  describedBy,
}: {
  label: string;
  options: { value: T; label: string; title?: string | undefined }[];
  value: T[];
  onChange: (next: T[]) => void;
  describedBy?: string | undefined;
}) {
  return (
    <div
      className="flex flex-wrap gap-2"
      role="group"
      aria-label={label}
      aria-describedby={describedBy}
    >
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            title={o.title}
            className={cx(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              on
                ? 'border-teal-600 bg-teal-50 text-teal-800 shadow-2xs'
                : 'border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:bg-teal-50/40',
            )}
            onClick={() => onChange(toggle(value, o.value))}
          >
            {on ? (
              <CheckCircle2 size={13} aria-hidden="true" />
            ) : (
              <span className="h-3 w-3 rounded-full border border-slate-300" aria-hidden="true" />
            )}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Small grey chips, or a muted text when there are none. */
function ChipList({ items, empty }: { items: string[]; empty: string }) {
  return items.length === 0 ? (
    <span className="text-slate-400">{empty}</span>
  ) : (
    <span className="inline-flex flex-wrap gap-1">
      {items.map((item, i) => (
        <Badge key={`${item}-${i}`}>{item}</Badge>
      ))}
    </span>
  );
}

/** Lists the hospital's bed types or bed tags, and adds, edits or deletes them. */
export function BedCatalogDrawer({
  kind,
  onClose,
  onChanged,
}: {
  kind: keyof typeof KINDS;
  onClose: () => void;
  /** After any change, so lists that show types or tags load again. */
  onChanged: () => void;
}) {
  const info = KINDS[kind];
  const Icon = info.icon;
  const { message, modal } = App.useApp();
  const { canCreate, canUpdate, canDelete } = usePermission();
  const [version, setVersion] = useState(0);
  const entries = useOptions<CatalogEntry>(info.endpoint, version);
  // The other list: tags to pick for a bed type, or the bed types that use each tag.
  const linked = useOptions<CatalogEntry>(kind === 'types' ? 'bed-tags' : 'bed-types', version);
  const linkedName = new Map(linked.items.map((e) => [e.id, e.name]));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const nameError = tried && draft && !draft.name.trim() ? 'Name is required.' : undefined;
  const roomTypesError =
    tried && kind === 'types' && draft?.room_types.length === 0
      ? 'Please select at least one room type.'
      : undefined;

  const counts = useMemo(() => {
    const active = entries.items.filter((e) => e.status === 'Active').length;
    return {
      total: entries.items.length,
      active,
      inactive: entries.items.length - active,
      unused: entries.items.filter((e) => e.bed_count === 0).length,
    };
  }, [entries.items]);

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return entries.items.filter(
      (e) =>
        (filter === 'all' ||
          (filter === 'active' && e.status === 'Active') ||
          (filter === 'inactive' && e.status === 'Inactive') ||
          (filter === 'unused' && e.bed_count === 0)) &&
        (!text || `${e.name} ${e.description ?? ''}`.toLowerCase().includes(text)),
    );
  }, [entries.items, query, filter]);

  /** A figure filters the list; choosing it again shows everything. */
  const pick = (next: Filter) => setFilter((current) => (current === next ? 'all' : next));
  const stats: StatItem[] = [
    {
      id: 'total',
      label: `All ${info.noun}s`,
      value: counts.total,
      note: 'In this hospital',
      icon: Layers,
      onSelect: () => setFilter('all'),
      selected: filter === 'all',
    },
    {
      id: 'active',
      label: 'Active',
      value: counts.active,
      note: 'Can be given to beds',
      icon: CheckCircle2,
      onSelect: () => pick('active'),
      selected: filter === 'active',
    },
    {
      id: 'inactive',
      label: 'Inactive',
      value: counts.inactive,
      note: 'Kept on their beds',
      icon: CircleOff,
      tone: 'attention',
      onSelect: () => pick('inactive'),
      selected: filter === 'inactive',
    },
    {
      id: 'unused',
      label: 'Not on any bed',
      value: counts.unused,
      note: 'Can be deleted',
      icon: BedDouble,
      onSelect: () => pick('unused'),
      selected: filter === 'unused',
    },
  ];

  const reload = () => {
    setVersion((v) => v + 1);
    onChanged();
  };

  const startEditing = (next: Draft) => {
    setDraft(next);
    setTried(false);
    setError('');
  };

  const backToList = () => {
    setDraft(null);
    setTried(false);
    setError('');
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft || saving) return;
    setTried(true);
    if (!draft.name.trim() || (kind === 'types' && draft.room_types.length === 0)) return;
    setSaving(true);
    setError('');
    const body = {
      name: draft.name.trim(),
      description: draft.description,
      status: draft.status,
      ...(kind === 'types' && { room_types: draft.room_types, tag_ids: draft.tag_ids }),
    };
    try {
      if (draft.id) await api.put(`${info.endpoint}/${draft.id}`, body);
      else await api.post(info.endpoint, body);
      void message.success(draft.id ? `Saved the ${info.noun}` : `Added the ${info.noun}`);
      backToList();
      reload();
    } catch (err: unknown) {
      setError(getErrorMessage(err, `Failed to save the ${info.noun}.`));
    } finally {
      setSaving(false);
    }
  };

  const remove = (entry: CatalogEntry) => {
    modal.confirm({
      title: `Delete ${entry.name}?`,
      content: `This ${info.noun} is not used by any bed, so it can be deleted.`,
      okText: 'Delete',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await api.delete(`${info.endpoint}/${entry.id}`);
          void message.success(`Deleted ${entry.name}`);
          reload();
        } catch (err: unknown) {
          void message.error(getErrorMessage(err, `Failed to delete the ${info.noun}.`));
        }
      },
    });
  };

  const loadError = entries.error || linked.error;
  const editingEntry = draft?.id ? entries.items.find((e) => e.id === draft.id) : undefined;

  /* ── Add / edit: takes the whole drawer ── */
  const form = draft && (
    <form
      noValidate
      className="ui-modal-form"
      aria-label={draft.id ? `Edit ${info.noun}` : `Add ${info.noun}`}
      onSubmit={(e) => {
        void save(e);
      }}
    >
      <div className="ui-modal-body">
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-1.5 self-start text-xs font-semibold text-teal-700 hover:underline disabled:opacity-50"
          onClick={backToList}
          disabled={saving}
        >
          <ArrowLeft size={13} aria-hidden="true" /> All {info.noun}s
        </button>
        {(error || loadError) && <Alert>{error || loadError}</Alert>}
        {editingEntry && editingEntry.bed_count > 0 && (
          <p className="m-0 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {bedsText(editingEntry.bed_count)} {editingEntry.bed_count === 1 ? 'has' : 'have'} this{' '}
            {info.noun}; changes show on {editingEntry.bed_count === 1 ? 'it' : 'them'} too.
          </p>
        )}

        <FormDrawerSection icon={<FileText size={13} />} title="Details">
          <div className="ui-form-grid">
            <FormDrawerField
              label="Name"
              required
              htmlFor="catalog-name"
              icon={<Icon size={15} />}
              hint="Up to 50 characters."
              error={nameError}
              full
            >
              <input
                id="catalog-name"
                className="ui-input"
                aria-required="true"
                aria-invalid={Boolean(nameError)}
                aria-describedby="catalog-name-note"
                value={draft.name}
                maxLength={50}
                placeholder={info.example}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </FormDrawerField>
            <FormDrawerField
              label="Description"
              htmlFor="catalog-description"
              hint="Optional. Shown in the list to tell similar entries apart."
              full
            >
              <textarea
                id="catalog-description"
                className="ui-textarea"
                rows={2}
                aria-describedby="catalog-description-note"
                value={draft.description}
                maxLength={500}
                placeholder={info.descriptionExample}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              />
            </FormDrawerField>
          </div>
        </FormDrawerSection>

        {kind === 'types' && (
          <>
            <FormDrawerSection
              icon={<DoorOpen size={13} />}
              title={
                <>
                  Used in room types <span className="text-rose-600">*</span>
                </>
              }
              extra={
                <span className="text-xs text-slate-500">
                  {draft.room_types.length} of {ROOM_TYPES.length}
                </span>
              }
            >
              <ChipGroup
                label="Used in room types"
                options={ROOM_TYPES.map((t) => ({ value: t, label: t }))}
                value={draft.room_types}
                onChange={(room_types) => setDraft({ ...draft, room_types })}
                describedBy={
                  roomTypesError ? 'catalog-room-types-error' : 'catalog-room-types-hint'
                }
              />
              {roomTypesError ? (
                <p id="catalog-room-types-error" role="alert" className="ui-form-error mt-2! mb-0!">
                  {roomTypesError}
                </p>
              ) : (
                <p id="catalog-room-types-hint" className="ui-form-hint mt-2! mb-0!">
                  Beds of this type can only be added to rooms of these types.
                </p>
              )}
            </FormDrawerSection>

            <FormDrawerSection
              icon={<Tags size={13} />}
              title="Tags its beds can carry"
              extra={
                draft.tag_ids.length > 0 && (
                  <span className="text-xs text-slate-500">{draft.tag_ids.length} chosen</span>
                )
              }
            >
              {linked.loading ? (
                <p className="m-0 text-[13px] text-slate-500">Loading…</p>
              ) : linked.items.length === 0 ? (
                <p className="m-0 text-[13px] text-slate-500">
                  No bed tags yet. Add them under Bed tags.
                </p>
              ) : (
                <ChipGroup
                  label="Tags its beds can carry"
                  options={linked.items
                    .filter((t) => t.status === 'Active' || draft.tag_ids.includes(t.id))
                    .map((t) => ({
                      value: t.id,
                      label: t.status === 'Active' ? t.name : `${t.name} (inactive)`,
                      title: t.description ?? undefined,
                    }))}
                  value={draft.tag_ids}
                  onChange={(tag_ids) => setDraft({ ...draft, tag_ids })}
                />
              )}
              <p className="ui-form-hint mt-2! mb-0!">
                Only these tags are offered for beds of this type.
              </p>
            </FormDrawerSection>
          </>
        )}

        <FormDrawerSection icon={<CheckCircle2 size={13} />} title="Status">
          <FormStatusCards
            active={draft.status === 'Active'}
            onChange={(active) => setDraft({ ...draft, status: active ? 'Active' : 'Inactive' })}
            activeText="Can be given to beds."
            inactiveText="Beds keep it; no new beds get it."
          />
        </FormDrawerSection>
      </div>

      <div className="ui-modal-foot">
        <span className="ui-form-foot-note">Fields marked * are required.</span>
        <div className="ui-form-foot-actions">
          <button
            type="button"
            className="ui-btn ui-btn-subtle"
            disabled={saving}
            onClick={backToList}
          >
            Cancel
          </button>
          <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
            {saving && <Loader2 size={14} className="is-spinning" aria-hidden="true" />}
            {draft.id ? 'Save Changes' : `Add ${info.noun}`}
          </button>
        </div>
      </div>
    </form>
  );

  /* ── The list ── */
  const list = (
    <div className="ui-modal-form">
      <div className="ui-modal-body">
        {loadError && <Alert>{loadError}</Alert>}

        {entries.items.length > 0 && (
          <>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <StatStrip label={`${info.title} summary`} items={stats} loading={entries.loading} />
            </div>
            <div className="ui-form-control">
              <span className="ui-form-control-icon" aria-hidden="true">
                <Search size={15} />
              </span>
              <input
                type="search"
                className="ui-input"
                aria-label={`Search ${info.noun}s`}
                placeholder={`Search ${info.noun}s by name or description…`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </>
        )}

        {entries.loading ? (
          <p className="m-0 text-[13px] text-slate-500">Loading…</p>
        ) : entries.items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-8 text-center">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-teal-50 text-teal-700">
              <Icon size={20} aria-hidden="true" />
            </span>
            <p className="m-0 text-sm font-semibold text-slate-800">No {info.noun}s yet.</p>
            <p className="m-0 max-w-sm text-xs text-slate-500">{info.emptyHint}</p>
          </div>
        ) : shown.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-500">
            No {info.noun}s match.{' '}
            <button
              type="button"
              className="cursor-pointer font-semibold text-teal-700 hover:underline"
              onClick={() => {
                setQuery('');
                setFilter('all');
              }}
            >
              Clear filters
            </button>
          </div>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label={info.title}>
            {shown.map((entry) => {
              const active = entry.status === 'Active';
              return (
                <li
                  key={entry.id}
                  className={cx(
                    'flex items-start gap-3 rounded-xl border border-slate-200 p-3 shadow-2xs transition-colors hover:border-teal-300',
                    active ? 'bg-white' : 'bg-slate-50/70',
                  )}
                >
                  <span
                    className={cx(
                      'grid h-9 w-9 shrink-0 place-items-center rounded-lg',
                      active ? 'bg-teal-50 text-teal-700' : 'bg-slate-100 text-slate-400',
                    )}
                    aria-hidden="true"
                  >
                    <Icon size={16} />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{entry.name}</span>
                      <Badge tone={active ? 'green' : 'neutral'}>{entry.status}</Badge>
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <BedDouble size={12} aria-hidden="true" />
                        {entry.bed_count === 0
                          ? 'Not on any bed'
                          : `On ${bedsText(entry.bed_count)}`}
                      </span>
                    </div>
                    {entry.description && (
                      <p className="m-0 text-xs text-slate-600">{entry.description}</p>
                    )}
                    {kind === 'types' ? (
                      <dl className="m-0 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 text-xs">
                        <dt className="text-slate-500">Rooms</dt>
                        <dd className="m-0">
                          <ChipList items={entry.room_types ?? []} empty="None" />
                        </dd>
                        <dt className="text-slate-500">Tags</dt>
                        <dd className="m-0">
                          <ChipList
                            items={(entry.tag_ids ?? []).map((t) => linkedName.get(t) ?? '…')}
                            empty="None"
                          />
                        </dd>
                      </dl>
                    ) : (
                      <div className="text-xs text-slate-600">
                        Used with:{' '}
                        {(entry.bed_type_ids ?? [])
                          .map((t) => linkedName.get(t) ?? '…')
                          .join(', ') || 'no bed type yet'}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {canUpdate('BEDS') && (
                      <button
                        type="button"
                        className={`${ICON_BUTTON} hover:bg-blue-50 hover:text-blue-600`}
                        aria-label={`Edit ${entry.name}`}
                        title="Edit"
                        onClick={() => startEditing(draftOf(entry))}
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                    )}
                    {canDelete('BEDS') && (
                      <button
                        type="button"
                        className={`${ICON_BUTTON} hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-500`}
                        aria-label={`Delete ${entry.name}`}
                        title={
                          entry.bed_count > 0 ? 'Used by beds: mark it Inactive instead' : 'Delete'
                        }
                        disabled={entry.bed_count > 0}
                        onClick={() => remove(entry)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="ui-modal-foot">
        <span className="ui-form-foot-note">
          Inactive {info.noun}s stay on the beds that have them.
        </span>
        <div className="ui-form-foot-actions">
          <button type="button" className="ui-btn ui-btn-subtle" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <Modal
      open
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="ui-form-drawer ui-theme-teal"
      // Adding is at hand at the top of the list; the form has its own Save at the bottom.
      headerActions={
        !draft &&
        canCreate('BEDS') && (
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            aria-label={`Add ${info.noun}`}
            title={`Add ${info.noun}`}
            onClick={() => startEditing(blank)}
          >
            <Plus size={14} aria-hidden="true" />
            <span className="hidden sm:inline">Add {info.noun}</span>
          </button>
        )
      }
      title={
        <FormDrawerTitle
          icon={<Icon size={19} />}
          title={draft ? (draft.id ? `Edit ${info.noun}` : `Add ${info.noun}`) : info.title}
          subtitle={
            draft
              ? draft.id
                ? `Change ${editingEntry?.name ?? `this ${info.noun}`}; the beds that have it keep it.`
                : `A new ${info.noun} for this hospital's beds.`
              : info.subtitle
          }
        />
      }
    >
      {form ?? list}
    </Modal>
  );
}
