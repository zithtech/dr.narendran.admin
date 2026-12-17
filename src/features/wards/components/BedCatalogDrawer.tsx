import { App } from 'antd';
import { Loader2, Pencil, Plus, Shapes, Tags, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { FormDrawerField, FormDrawerTitle } from '../../../components/ui/FormDrawerParts';
import { Modal } from '../../../components/ui/Modal';
import { Alert, Badge } from '../../../components/ui/primitives';
import { usePermission } from '../../../context/PermissionContext';
import api from '../../../utils/api';
import { getErrorMessage } from '../../../utils/errors';
import type { ActiveStatus, CatalogEntry } from '../types';
import { useOptions } from '../useOptions';
import { ChoiceCards } from './WardUi';

const KINDS = {
  types: {
    endpoint: 'bed-types',
    title: 'Bed types',
    noun: 'bed type',
    subtitle: 'The kinds of bed a hospital has, such as General, ICU or Isolation.',
    icon: Shapes,
    example: 'e.g. Pediatric',
  },
  tags: {
    endpoint: 'bed-tags',
    title: 'Bed tags',
    noun: 'bed tag',
    subtitle:
      'Features a bed can have, such as oxygen or special equipment. A bed can have several.',
    icon: Tags,
    example: 'e.g. Ventilator',
  },
} as const;

interface Draft {
  id: string | null;
  name: string;
  description: string;
  status: ActiveStatus;
}

const blank: Draft = { id: null, name: '', description: '', status: 'Active' };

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
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);
  const nameError = tried && draft && !draft.name.trim() ? 'Name is required.' : undefined;

  const reload = () => {
    setVersion((v) => v + 1);
    onChanged();
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft || saving) return;
    setTried(true);
    if (!draft.name.trim()) return;
    setSaving(true);
    setError('');
    const body = {
      name: draft.name.trim(),
      description: draft.description,
      status: draft.status,
    };
    try {
      if (draft.id) await api.put(`${info.endpoint}/${draft.id}`, body);
      else await api.post(info.endpoint, body);
      void message.success(draft.id ? `Saved the ${info.noun}` : `Added the ${info.noun}`);
      setDraft(null);
      setTried(false);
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

  return (
    <Modal
      open
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="ui-form-drawer ui-theme-teal"
      title={
        <FormDrawerTitle icon={<Icon size={19} />} title={info.title} subtitle={info.subtitle} />
      }
    >
      <div className="ui-modal-form">
        <div className="ui-modal-body">
          {(error || entries.error) && <Alert>{error || entries.error}</Alert>}

          {draft ? (
            <form
              noValidate
              className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/40 p-3"
              aria-label={draft.id ? `Edit ${info.noun}` : `Add ${info.noun}`}
              onSubmit={(e) => {
                void save(e);
              }}
            >
              <div className="ui-form-grid">
                <FormDrawerField label="Name" required htmlFor="catalog-name" error={nameError}>
                  <input
                    id="catalog-name"
                    className="ui-input"
                    aria-required="true"
                    aria-invalid={Boolean(nameError)}
                    value={draft.name}
                    maxLength={50}
                    placeholder={info.example}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </FormDrawerField>
                <FormDrawerField label="Description" htmlFor="catalog-description">
                  <input
                    id="catalog-description"
                    className="ui-input"
                    value={draft.description}
                    maxLength={500}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  />
                </FormDrawerField>
              </div>
              <ChoiceCards
                label="Status"
                value={draft.status}
                onChange={(status) => setDraft({ ...draft, status })}
                options={[
                  {
                    value: 'Active',
                    label: 'Active',
                    text: 'Can be given to beds.',
                    dot: '#22c55e',
                  },
                  {
                    value: 'Inactive',
                    label: 'Inactive',
                    text: 'Beds keep it; no new beds get it.',
                    dot: '#94a3b8',
                  },
                ]}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="ui-btn ui-btn-subtle"
                  disabled={saving}
                  onClick={() => {
                    setDraft(null);
                    setTried(false);
                    setError('');
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
                  {saving && <Loader2 size={14} className="is-spinning" aria-hidden="true" />}
                  {draft.id ? 'Save Changes' : `Add ${info.noun}`}
                </button>
              </div>
            </form>
          ) : (
            canCreate('BEDS') && (
              <button
                type="button"
                className="ui-btn ui-btn-neutral"
                onClick={() => {
                  setDraft(blank);
                  setError('');
                }}
              >
                <Plus size={14} aria-hidden="true" /> Add {info.noun}
              </button>
            )
          )}

          {entries.loading ? (
            <p className="m-0 text-[13px] text-slate-500">Loading…</p>
          ) : entries.items.length === 0 ? (
            <p className="m-0 text-[13px] text-slate-500">No {info.noun}s yet.</p>
          ) : (
            <ul className="m-0 list-none divide-y divide-slate-100 rounded-xl border border-slate-200 p-0">
              {entries.items.map((entry) => (
                <li key={entry.id} className="flex items-start gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-800">{entry.name}</span>
                      <Badge tone={entry.status === 'Active' ? 'green' : 'neutral'}>
                        {entry.status}
                      </Badge>
                    </div>
                    <div className="text-xs text-slate-500">
                      {entry.description ?? 'No description'} · used by {entry.bed_count} bed
                      {entry.bed_count === 1 ? '' : 's'}
                    </div>
                  </div>
                  {canUpdate('BEDS') && (
                    <button
                      type="button"
                      className="ui-btn ui-btn-subtle"
                      aria-label={`Edit ${entry.name}`}
                      title="Edit"
                      onClick={() => {
                        setDraft({
                          id: entry.id,
                          name: entry.name,
                          description: entry.description ?? '',
                          status: entry.status,
                        });
                        setError('');
                      }}
                    >
                      <Pencil size={13} aria-hidden="true" />
                    </button>
                  )}
                  {canDelete('BEDS') && (
                    <button
                      type="button"
                      className="ui-btn ui-btn-subtle"
                      aria-label={`Delete ${entry.name}`}
                      title={
                        entry.bed_count > 0 ? 'Used by beds: mark it Inactive instead' : 'Delete'
                      }
                      disabled={entry.bed_count > 0}
                      onClick={() => remove(entry)}
                    >
                      <Trash2 size={13} className="text-rose-600" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="ui-modal-foot">
          <span className="ui-form-foot-note">
            Inactive {info.noun}s stay on the beds that have them.
          </span>
          <div className="ui-form-foot-actions">
            <button type="button" className="ui-btn ui-btn-neutral" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
