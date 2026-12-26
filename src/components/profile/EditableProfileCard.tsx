import { Check, Loader2, type LucideIcon, Pencil, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import SearchableSelect, { type SearchableSelectOption } from '../ui/SearchableSelect';

export interface ProfileField {
  key: string;
  label: string;
  /** What is shown while not editing; defaults to the value itself. */
  display?: string;
  type?: 'text' | 'tel' | 'date';
  max?: string;
  maxLength?: number;
  options?: SearchableSelectOption[];
  /** A small icon shown beside the field while not editing. */
  icon?: LucideIcon;
}

interface EditableProfileCardProps {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  tone: { background: string; borderColor: string; color: string };
  fields: ProfileField[];
  values: Record<string, string>;
  /** Saves the values; rejects with a readable Error when they cannot be saved. */
  onSave: (values: Record<string, string>) => Promise<void>;
}

/** A profile card that shows its fields and turns into a small form to edit them. */
export function EditableProfileCard({
  title,
  subtitle,
  icon: Icon,
  tone,
  fields,
  values,
  onSave,
}: EditableProfileCardProps) {
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    setDraft(null);
    setError('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError('');
    try {
      await onSave(draft);
      close();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="doctor-view-card">
      <div className="doctor-view-header">
        <div className="doctor-view-badge" style={tone}>
          <Icon size={16} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="doctor-view-title">{title}</div>
          <div className="doctor-view-subtitle">{subtitle}</div>
        </div>
        <button
          type="button"
          onClick={() => (draft ? close() : setDraft(values))}
          disabled={saving}
          className="doctor-add-slot-btn"
          aria-label={draft ? `Cancel editing ${title}` : `Edit ${title}`}
        >
          {draft ? <X size={13} /> : <Pencil size={12} />}
          <span>{draft ? 'Cancel' : 'Edit'}</span>
        </button>
      </div>

      {draft ? (
        <form onSubmit={(e) => void submit(e)} className="doctor-slot-inline-form" noValidate>
          <div className="doctor-grid-2col">
            {fields.map((field) => {
              const id = `profile-${field.key}`;
              const change = (value: string) =>
                setDraft((current) => ({ ...current, [field.key]: value }));
              return (
                <div key={field.key} className="doctor-form-field">
                  <label htmlFor={id} className="doctor-field-micro-label">
                    {field.label}
                  </label>
                  {field.options ? (
                    <SearchableSelect
                      id={id}
                      aria-label={field.label}
                      value={draft[field.key] ?? ''}
                      onChange={change}
                      options={field.options}
                      searchable={false}
                    />
                  ) : (
                    <input
                      id={id}
                      type={field.type ?? 'text'}
                      value={draft[field.key] ?? ''}
                      onChange={(e) => change(e.target.value)}
                      max={field.max}
                      maxLength={field.maxLength}
                      className="doctor-custom-time-input"
                    />
                  )}
                </div>
              );
            })}
          </div>
          {error && (
            <div className="doctor-inline-error" role="alert">
              {error}
            </div>
          )}
          <div className="doctor-slot-form-actions">
            <button type="submit" disabled={saving} className="doctor-slot-save-btn">
              {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={13} />}
              <span>{saving ? 'Saving…' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="doctor-grid-2col">
          {fields.map((field) => (
            <div key={field.key} className="doctor-info-field">
              {field.icon && (
                <span className="doctor-info-icon" aria-hidden="true">
                  <field.icon size={14} />
                </span>
              )}
              <div className="doctor-info-label">{field.label}</div>
              <div className="doctor-info-value">
                {(field.display ?? values[field.key]) || (
                  <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>Not recorded</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
