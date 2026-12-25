import { App } from 'antd';
import {
  BookOpen,
  FileText,
  Link as LinkIcon,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { type FormEvent, useId, useRef, useState } from 'react';

import {
  FormDrawerField,
  FormDrawerSection,
  FormDrawerTitle,
} from '../../../components/ui/FormDrawerParts';
import { Modal } from '../../../components/ui/Modal';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { getErrorMessage } from '../../../utils/errors';
import { adminSupportApi } from '../api/adminSupportApi';
import type { SupportAudience } from '../lib/supportLabels';
import type { SupportKnowledgeArticle, TicketCategory } from '../types/support';

const AUDIENCE_NAMES: Record<SupportAudience, string> = {
  DOCTOR: 'Doctor ',
  PATIENT: 'Patient ',
  ALL: '',
};

const STATUS_OPTIONS = [
  { value: 'PUBLISHED', label: 'Published (used by the AI and the apps)' },
  { value: 'DRAFT', label: 'Draft (under internal review)' },
  { value: 'ARCHIVED', label: 'Archived (retired)' },
];

const slugFrom = (title: string) =>
  title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

/** Adds or edits an article. Mount it when it opens, so that each time starts afresh. */
export function ArticleFormDrawer({
  article,
  audience,
  categories,
  onClose,
  onSaved,
  onDelete,
}: {
  /** Null for a new one. */
  article: SupportKnowledgeArticle | null;
  audience: SupportAudience;
  categories: { value: TicketCategory; label: string }[];
  onClose: () => void;
  onSaved: () => void;
  /** Left out when the user may not delete articles. */
  onDelete?: ((article: SupportKnowledgeArticle) => void) | undefined;
}) {
  const { message } = App.useApp();
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState({
    title: article?.title ?? '',
    slug: article?.slug ?? '',
    category:
      article?.category ?? (audience === 'DOCTOR' ? 'SCHEDULE_AVAILABILITY' : 'APPOINTMENTS'),
    content: article?.content ?? '',
    keywords: article?.keywords ?? [],
    isFaq: article?.is_faq ?? true,
    status: article?.status ?? 'PUBLISHED',
  });
  const [keyword, setKeyword] = useState('');
  const [saving, setSaving] = useState(false);
  /** Field errors show after the first try to save, then follow what is typed. */
  const [showErrors, setShowErrors] = useState(false);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const problems = {
    ...(!form.title.trim() && { title: 'Article title is required.' }),
    ...(!form.content.trim() && { content: 'Article text is required.' }),
  };
  const errors: { title?: string; content?: string } = showErrors ? problems : {};

  // An article may have a category of the other audience; keep it selectable.
  const categoryOptions = categories.some((c) => c.value === form.category)
    ? categories
    : [...categories, { value: form.category, label: form.category.replace(/_/g, ' ').toLowerCase() }];

  const addKeyword = () => {
    const word = keyword.trim();
    if (word && !form.keywords.includes(word)) set('keywords', [...form.keywords, word]);
    setKeyword('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const firstProblem = Object.keys(problems)[0];
    if (firstProblem) {
      setShowErrors(true);
      formRef.current?.querySelector<HTMLElement>(`[id="${uid}-${firstProblem}"]`)?.focus();
      return;
    }
    const payload = {
      ...form,
      title: form.title.trim(),
      slug: form.slug.trim() || slugFrom(form.title),
      content: form.content.trim(),
    };
    setSaving(true);
    try {
      if (article) await adminSupportApi.updateArticle(article.id, payload);
      else await adminSupportApi.createArticle(payload);
      void message.success(article ? 'Article updated' : 'Article created');
      onSaved();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to save article'));
      setSaving(false);
    }
  };

  const who = AUDIENCE_NAMES[audience];
  return (
    <Modal
      open
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="ui-form-drawer"
      title={
        <FormDrawerTitle
          icon={<BookOpen size={19} />}
          title={`${article ? 'Edit' : 'New'} ${who}Knowledge Article`}
          subtitle={`${who}Support knowledge base. The AI assistant answers from this text too.`}
        />
      }
    >
      <form
        ref={formRef}
        noValidate
        className="ui-modal-form"
        onSubmit={(e) => {
          void submit(e);
        }}
      >
        <div className="ui-modal-body">
          <FormDrawerSection icon={<BookOpen size={13} />} title="Article">
            <div className="ui-form-grid">
              <FormDrawerField
                label="Article title"
                htmlFor={`${uid}-title`}
                required
                full
                icon={<FileText size={15} />}
                error={errors.title}
              >
                <input
                  id={`${uid}-title`}
                  className="ui-input"
                  aria-required="true"
                  aria-invalid={Boolean(errors.title)}
                  aria-describedby={errors.title && `${uid}-title-note`}
                  value={form.title}
                  onChange={(e) => set('title', e.target.value)}
                  placeholder={
                    audience === 'DOCTOR'
                      ? 'e.g. How to block slots in an emergency'
                      : 'e.g. How to prepare for a fasting blood test'
                  }
                />
              </FormDrawerField>
              <FormDrawerField label="Category" htmlFor={`${uid}-category`} required>
                <SearchableSelect
                  id={`${uid}-category`}
                  aria-label="Category"
                  value={form.category}
                  onChange={(v) => v && set('category', v as TicketCategory)}
                  options={categoryOptions}
                  searchable={false}
                  isSet={false}
                />
              </FormDrawerField>
              <FormDrawerField label="Status" htmlFor={`${uid}-status`} required>
                <SearchableSelect
                  id={`${uid}-status`}
                  aria-label="Status"
                  value={form.status}
                  onChange={(v) => v && set('status', v as SupportKnowledgeArticle['status'])}
                  options={STATUS_OPTIONS}
                  searchable={false}
                  isSet={false}
                />
              </FormDrawerField>
              <FormDrawerField
                label="Web address ending (slug)"
                htmlFor={`${uid}-slug`}
                full
                icon={<LinkIcon size={15} />}
                hint="Left empty, it is made from the title."
              >
                <input
                  id={`${uid}-slug`}
                  className="ui-input"
                  aria-describedby={`${uid}-slug-note`}
                  value={form.slug}
                  onChange={(e) => set('slug', e.target.value)}
                  placeholder="e.g. slot-blocking-guidelines"
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<FileText size={13} />} title="Article text">
            <FormDrawerField
              label="Text"
              htmlFor={`${uid}-content`}
              required
              full
              hint="Write it clearly: the AI assistant uses it word for word as its source."
              error={errors.content}
            >
              <textarea
                id={`${uid}-content`}
                className="ui-textarea"
                rows={9}
                aria-required="true"
                aria-invalid={Boolean(errors.content)}
                aria-describedby={`${uid}-content-note`}
                value={form.content}
                onChange={(e) => set('content', e.target.value)}
              />
            </FormDrawerField>
          </FormDrawerSection>

          <FormDrawerSection icon={<Search size={13} />} title="Search and FAQ">
            <FormDrawerField
              label="Keywords"
              htmlFor={`${uid}-keyword`}
              full
              icon={<Tag size={15} />}
              hint="Press Enter to add a word."
            >
              <input
                id={`${uid}-keyword`}
                className="ui-input"
                aria-describedby={`${uid}-keyword-note`}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                // A word typed but not entered would be lost on saving.
                onBlur={addKeyword}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addKeyword();
                  }
                }}
              />
            </FormDrawerField>
            {form.keywords.length > 0 && (
              <div className="ui-form-chips">
                {form.keywords.map((word) => (
                  <button
                    key={word}
                    type="button"
                    className="ui-form-chip inline-flex items-center gap-1"
                    aria-label={`Remove keyword ${word}`}
                    onClick={() =>
                      set(
                        'keywords',
                        form.keywords.filter((k) => k !== word),
                      )
                    }
                  >
                    {word}
                    <X size={11} aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
            <label
              htmlFor={`${uid}-faq`}
              aria-label="Show as a quick FAQ card"
              className="ui-form-subpanel flex cursor-pointer items-center justify-between gap-3"
            >
              <span>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Sparkles size={13} aria-hidden="true" /> Show as a quick FAQ card
                </span>
                <span className="text-[11.5px] text-slate-600">
                  A quick answer in the {audience === 'DOCTOR' ? 'doctor app' : 'support center'}.
                </span>
              </span>
              <input
                id={`${uid}-faq`}
                type="checkbox"
                className="ui-checkbox"
                checked={form.isFaq}
                onChange={(e) => set('isFaq', e.target.checked)}
              />
            </label>
          </FormDrawerSection>
        </div>

        <div className="ui-modal-foot">
          {article && onDelete ? (
            <button
              type="button"
              className="ui-btn ui-btn-subtle text-rose-600"
              disabled={saving}
              onClick={() => onDelete(article)}
            >
              <Trash2 size={13} aria-hidden="true" /> Delete
            </button>
          ) : (
            <span className="ui-form-foot-note">Fields marked * are required.</span>
          )}
          <div className="ui-form-foot-actions">
            <button
              type="button"
              className="ui-btn ui-btn-subtle"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
              {saving ? 'Saving…' : article ? 'Update article' : 'Save article'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
