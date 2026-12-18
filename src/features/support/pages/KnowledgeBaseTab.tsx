import { App } from 'antd';
import { BookOpen, HelpCircle, ThumbsDown, ThumbsUp, Trash2, X } from 'lucide-react';
import { type FormEvent, type ReactNode, useMemo, useState } from 'react';

import { DataView, type Facet } from '../../../components/ui/DataView';
import { Drawer, DrawerSection } from '../../../components/ui/Drawer';
import { FormDrawerSection } from '../../../components/ui/FormDrawerParts';
import { ConfirmDialog } from '../../../components/ui/Modal';
import { Badge } from '../../../components/ui/primitives';
import { QuickSelect } from '../../../components/ui/QuickSelect';
import { StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import { timeAgo } from '../../../lib/format';
import { getErrorMessage } from '../../../utils/errors';
import { adminSupportApi } from '../api/adminSupportApi';
import {
  ARTICLE_COLUMN_GROUPS,
  ArticleActions,
  ArticleCard,
  articleColumns,
} from '../components/ArticleListParts';
import { useSupportArticles } from '../hooks/useSupportArticles';
import { ARTICLE_STATUS_LABELS, labelOf, type SupportAudience } from '../lib/supportLabels';
import { articleStats, type ArticleView, inArticleView } from '../lib/supportStats';
import type { SupportKnowledgeArticle, TicketCategory } from '../types/support';

interface ArticleFormValues {
  title: string;
  slug: string;
  category: TicketCategory;
  content: string;
  keywords: string[];
  isFaq: boolean;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  audience: 'DOCTOR' | 'PATIENT' | 'ALL';
}

const DOCTOR_CATEGORIES: { value: TicketCategory; label: string }[] = [
  { value: 'APPOINTMENTS', label: 'Appointments & Bookings' },
  { value: 'PRESCRIPTIONS', label: 'Prescriptions & Clinical Notes' },
  { value: 'SCHEDULE_AVAILABILITY', label: 'Schedule & Slot Availability' },
  { value: 'PATIENT_CONSULTATION', label: 'Patient Consultation & EHR' },
  { value: 'PAYOUTS_SETTLEMENTS', label: 'Doctor Payouts & Settlements' },
  { value: 'LAB_REPORTS', label: 'Diagnostic Lab Reports' },
  { value: 'TECHNICAL_HELP', label: 'Doctor App Technical Help' },
  { value: 'GENERAL_INQUIRY', label: 'General Clinical Inquiries' },
];

const PATIENT_CATEGORIES: { value: TicketCategory; label: string }[] = [
  { value: 'APPOINTMENTS', label: 'Doctor Appointments & Visits' },
  { value: 'PRESCRIPTIONS', label: 'Prescriptions & Medication Advice' },
  { value: 'MEDICINE_ORDERS', label: 'Pharmacy & Medicine Orders' },
  { value: 'LAB_REPORTS', label: 'Lab Test Reports' },
  { value: 'PAYMENTS', label: 'Billing, Invoices & Payments' },
  { value: 'TECHNICAL_HELP', label: 'Patient App Technical Support' },
  { value: 'GENERAL_INQUIRY', label: 'General Clinic Inquiries' },
];

const ALL_CATEGORIES: { value: TicketCategory; label: string }[] = [
  ...DOCTOR_CATEGORIES,
  ...PATIENT_CATEGORIES.filter((p) => !DOCTOR_CATEGORIES.some((d) => d.value === p.value)),
];

const labelsOf = (categories: { value: string; label: string }[]) =>
  Object.fromEntries(categories.map((c) => [c.value, c.label]));

/** The wording of the page first; the other one covers categories only it has. */
const CATEGORY_LABELS: Record<SupportAudience, Record<string, string>> = {
  DOCTOR: labelsOf(ALL_CATEGORIES),
  PATIENT: labelsOf([...ALL_CATEGORIES, ...PATIENT_CATEGORIES]),
  ALL: labelsOf(ALL_CATEGORIES),
};

const VIEWS: Record<ArticleView, string> = { FAQ: 'FAQ cards', ...ARTICLE_STATUS_LABELS };

const SEARCH_PLACEHOLDERS: Record<SupportAudience, string> = {
  DOCTOR: 'Search doctor guides, keywords…',
  PATIENT: 'Search patient FAQs, keywords…',
  ALL: 'Search articles, keywords…',
};

const searchFields = (a: SupportKnowledgeArticle) => [
  a.title,
  a.slug,
  a.content,
  ...(a.keywords ?? []),
];

/** The knowledge base of a support page. Give it a `key` per audience. */
export function KnowledgeBaseTab({
  audience,
  title,
  subtitle,
  nav,
}: {
  audience: SupportAudience;
  title: string;
  subtitle: string;
  nav: ReactNode;
}) {
  const isDoctorView = audience === 'DOCTOR';
  const isPatientView = audience === 'PATIENT';
  const formatCategory = (category: string) => labelOf(CATEGORY_LABELS[audience], category);

  const { message } = App.useApp();
  const { canCreate, canUpdate, canDelete } = usePermission();
  const isCreatable = isDoctorView
    ? canCreate('DOCTOR_SUPPORT', ['SUPPORT', 'PATIENT_SUPPORT'])
    : canCreate('PATIENT_SUPPORT', ['SUPPORT', 'DOCTOR_SUPPORT']);
  const isUpdatable = isDoctorView
    ? canUpdate('DOCTOR_SUPPORT', ['SUPPORT', 'PATIENT_SUPPORT'])
    : canUpdate('PATIENT_SUPPORT', ['SUPPORT', 'DOCTOR_SUPPORT']);
  const isDeletable = isDoctorView
    ? canDelete('DOCTOR_SUPPORT', ['SUPPORT', 'PATIENT_SUPPORT'])
    : canDelete('PATIENT_SUPPORT', ['SUPPORT', 'DOCTOR_SUPPORT']);

  const activeCategoryList = isDoctorView
    ? DOCTOR_CATEGORIES
    : isPatientView
      ? PATIENT_CATEGORIES
      : ALL_CATEGORIES;

  const resource = useSupportArticles();
  const [view, setView] = useState<ArticleView | ''>('');

  // Common Drawer State
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [editingArticle, setEditingArticle] = useState<SupportKnowledgeArticle | null>(null);
  const [formValues, setFormValues] = useState<ArticleFormValues>({
    title: '',
    slug: '',
    category: isDoctorView ? 'SCHEDULE_AVAILABILITY' : 'APPOINTMENTS',
    content: '',
    keywords: [],
    isFaq: true,
    status: 'PUBLISHED',
    audience: isDoctorView ? 'DOCTOR' : isPatientView ? 'PATIENT' : 'ALL',
  });
  const [keywordInput, setKeywordInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Delete Confirmation
  const [deleteConfirmArticle, setDeleteConfirmArticle] = useState<SupportKnowledgeArticle | null>(
    null,
  );

  const facets = useMemo<Facet<SupportKnowledgeArticle>[]>(
    () => [
      {
        id: 'category',
        label: 'Category',
        allLabel: 'All categories',
        quick: true,
        value: (a) => a.category,
        optionLabel: (v) => labelOf(CATEGORY_LABELS[audience], v),
      },
      {
        id: 'type',
        label: 'Type',
        allLabel: 'FAQs and guides',
        value: (a) => (a.is_faq ? 'FAQ' : 'GUIDE'),
        optionLabel: (v) => (v === 'FAQ' ? 'FAQ card' : 'Guide'),
        order: ['FAQ', 'GUIDE'],
      },
      {
        id: 'feedback',
        label: 'Feedback',
        allLabel: 'Any feedback',
        value: (a) =>
          a.helpful_count || a.not_helpful_count
            ? a.not_helpful_count > a.helpful_count
              ? 'NOT_HELPFUL'
              : 'HELPFUL'
            : 'NONE',
        optionLabel: (v) =>
          ({ HELPFUL: 'Mostly helpful', NOT_HELPFUL: 'Mostly not helpful' })[v] ?? 'No ratings yet',
        order: ['HELPFUL', 'NOT_HELPFUL', 'NONE'],
      },
    ],
    [audience],
  );

  // Drawer Handlers
  const handleOpenCreateDrawer = () => {
    setEditingArticle(null);
    setFormValues({
      title: '',
      slug: '',
      category: isDoctorView ? 'SCHEDULE_AVAILABILITY' : 'APPOINTMENTS',
      content: '',
      keywords: [],
      isFaq: true,
      status: 'PUBLISHED',
      audience: isDoctorView ? 'DOCTOR' : isPatientView ? 'PATIENT' : 'ALL',
    });
    setKeywordInput('');
    setDrawerVisible(true);
  };

  const handleOpenEditDrawer = (article: SupportKnowledgeArticle) => {
    setEditingArticle(article);
    setFormValues({
      title: article.title,
      slug: article.slug,
      category: article.category,
      content: article.content,
      keywords: article.keywords ?? [],
      isFaq: article.is_faq,
      status: article.status,
      audience: isDoctorView ? 'DOCTOR' : isPatientView ? 'PATIENT' : 'ALL',
    });
    setKeywordInput('');
    setDrawerVisible(true);
  };

  const handleAddKeyword = () => {
    const trimmed = keywordInput.trim();
    if (!trimmed) return;
    if (!formValues.keywords.includes(trimmed)) {
      setFormValues((prev) => ({ ...prev, keywords: [...prev.keywords, trimmed] }));
    }
    setKeywordInput('');
  };

  const handleRemoveKeyword = (kwToRemove: string) => {
    setFormValues((prev) => ({
      ...prev,
      keywords: prev.keywords.filter((kw) => kw !== kwToRemove),
    }));
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!formValues.title.trim()) {
      void message.error('Please enter an article title');
      return;
    }
    if (!formValues.content.trim()) {
      void message.error('Please enter article content');
      return;
    }

    try {
      setSubmitting(true);
      const payload = {
        title: formValues.title.trim(),
        slug:
          formValues.slug.trim() ||
          formValues.title
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, ''),
        category: formValues.category,
        content: formValues.content.trim(),
        keywords: formValues.keywords,
        isFaq: formValues.isFaq,
        status: formValues.status,
      };

      if (editingArticle) {
        await adminSupportApi.updateArticle(editingArticle.id, payload);
        void message.success('Article updated successfully');
      } else {
        await adminSupportApi.createArticle(payload);
        void message.success(
          isDoctorView
            ? 'Doctor knowledge article created and published'
            : 'Patient knowledge article created and published',
        );
      }
      setDrawerVisible(false);
      await resource.refresh();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to save article'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteArticle = async (id: string) => {
    try {
      await adminSupportApi.deleteArticle(id);
      void message.success('Article removed successfully');
      setDrawerVisible(false);
      await resource.refresh();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to delete article'));
    }
  };

  const createLabel = isDoctorView
    ? 'New Doctor Article'
    : isPatientView
      ? 'New Patient Article'
      : 'New Article';
  const actions = {
    onOpen: handleOpenEditDrawer,
    onEdit: isUpdatable ? handleOpenEditDrawer : undefined,
    onDelete: isDeletable ? setDeleteConfirmArticle : undefined,
  };
  // Also set by the stats cards, so it lives outside the facets.
  const quickSelect = {
    label: 'Article view',
    allLabel: 'All articles',
    labels: VIEWS,
    value: view,
    onChange: setView,
  };
  const activeId = drawerVisible ? (editingArticle?.id ?? null) : null;

  return (
    <>
      <DataView<SupportKnowledgeArticle>
        prefsKey={`${audience}_SUPPORT_ARTICLES`}
        layout="workspace"
        accent="teal"
        title={title}
        subtitle={subtitle}
        icon={BookOpen}
        noun="article"
        nounPlural="articles"
        resource={resource}
        summary={
          <>
            {nav}
            {/* Nothing to count when the list itself failed to load; the table shows the error. */}
            {resource.error && !resource.syncedAt ? null : (
              <StatStrip
                label="Knowledge base summary"
                items={articleStats(resource.items, view, setView)}
                loading={resource.loading && !resource.syncedAt}
              />
            )}
            <QuickSelect placement="phone" {...quickSelect} />
          </>
        }
        searchPlaceholder={SEARCH_PLACEHOLDERS[audience]}
        searchFields={searchFields}
        facets={facets}
        dateOf={(a) => a.updated_at || a.created_at}
        dateLabel="Updated"
        activeTab={view}
        onTabChange={() => setView('')}
        tabFilter={inArticleView}
        scope={view}
        toolbarExtra={<QuickSelect placement="toolbar" {...quickSelect} />}
        columnGroups={ARTICLE_COLUMN_GROUPS}
        columns={articleColumns(formatCategory, handleOpenEditDrawer)}
        createLabel={createLabel}
        onCreate={handleOpenCreateDrawer}
        canCreate={isCreatable}
        canUpdate={isUpdatable}
        canDelete={isDeletable}
        view="drawer"
        viewExtra={(a) => (
          <FormDrawerSection icon={<BookOpen size={13} />} title="Article text">
            <p className="m-0 text-xs leading-relaxed whitespace-pre-wrap text-slate-700">
              {a.content}
            </p>
          </FormDrawerSection>
        )}
        onRowClick={handleOpenEditDrawer}
        activeId={activeId}
        rowActions={(a) => <ArticleActions article={a} actions={actions} />}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(a) => (
          <ArticleCard
            key={a.id}
            article={a}
            category={formatCategory(a.category)}
            actions={actions}
            isActive={activeId === a.id}
          />
        )}
        emptyTitle="No articles yet"
        emptyHint="Articles and FAQs written here are also used by the AI assistant."
      />

      {/* 3. Common Drawer for Create / Edit Article (Replacing Center Modal) */}
      <Drawer
        open={drawerVisible}
        onClose={() => !submitting && setDrawerVisible(false)}
        label={
          isDoctorView
            ? 'DOCTOR SUPPORT KNOWLEDGE BASE'
            : isPatientView
              ? 'PATIENT SUPPORT KNOWLEDGE BASE'
              : 'SUPPORT KNOWLEDGE BASE'
        }
        title={
          editingArticle
            ? isDoctorView
              ? 'Edit Doctor Knowledge Article'
              : isPatientView
                ? 'Edit Patient Knowledge Article'
                : 'Edit Knowledge Article'
            : isDoctorView
              ? 'New Doctor Knowledge Article'
              : isPatientView
                ? 'New Patient Knowledge Article'
                : 'New Knowledge Article'
        }
        subtitle="Clinical guidelines, FAQs, and AI grounding text for patient and doctor assistance"
        icon={<BookOpen size={20} className="text-blue-600" />}
        size="lg"
        className="kb-article-drawer"
        tags={
          editingArticle ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                tone={
                  editingArticle.status === 'PUBLISHED'
                    ? 'green'
                    : editingArticle.status === 'DRAFT'
                      ? 'amber'
                      : 'neutral'
                }
              >
                {editingArticle.status}
              </Badge>
              {editingArticle.is_faq && <Badge tone="violet">FAQ Card</Badge>}
              <Badge tone="blue">{formatCategory(editingArticle.category)}</Badge>
            </div>
          ) : undefined
        }
        stats={
          editingArticle
            ? [
                {
                  label: 'Helpful',
                  value: editingArticle.helpful_count || 0,
                  icon: <ThumbsUp size={12} className="text-emerald-500" />,
                },
                {
                  label: 'Unhelpful',
                  value: editingArticle.not_helpful_count || 0,
                  icon: <ThumbsDown size={12} className="text-rose-500" />,
                },
                {
                  label: 'Satisfaction',
                  value: `${
                    (editingArticle.helpful_count || 0) + (editingArticle.not_helpful_count || 0) >
                    0
                      ? Math.round(
                          ((editingArticle.helpful_count || 0) /
                            ((editingArticle.helpful_count || 0) +
                              (editingArticle.not_helpful_count || 0))) *
                            100,
                        )
                      : 100
                  }%`,
                },
                {
                  label: 'Updated',
                  value: timeAgo(editingArticle.updated_at || editingArticle.created_at),
                },
              ]
            : undefined
        }
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <div>
              {editingArticle && isDeletable && (
                <button
                  type="button"
                  onClick={() => setDeleteConfirmArticle(editingArticle)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-600 shadow-2xs transition-colors hover:bg-rose-50"
                >
                  <Trash2 size={13} />
                  <span>Delete</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                className="ui-btn ui-btn-subtle"
                onClick={() => setDrawerVisible(false)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="knowledge-article-drawer-form"
                className="ui-btn ui-btn-primary"
                disabled={submitting}
                style={{
                  background:
                    'linear-gradient(135deg, var(--color-blue-600) 0%, var(--color-blue-700) 100%)',
                  borderColor: 'var(--color-blue-700)',
                  color: '#ffffff',
                  boxShadow: '0 2px 6px color-mix(in srgb, var(--color-blue-600) 28%, transparent)',
                }}
              >
                {submitting ? 'Saving…' : editingArticle ? 'Update Article' : 'Save Article'}
              </button>
            </div>
          </div>
        }
      >
        <form
          id="knowledge-article-drawer-form"
          onSubmit={(e) => {
            void handleFormSubmit(e);
          }}
          className="kb-article-form space-y-4 p-4"
        >
          {/* Section 1: Article Identity & Target */}
          <DrawerSection title="Article Identity & Scope" className="kb-article-section">
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="article-title-input"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Article Title <span className="text-rose-500">*</span>
                </label>
                <input
                  id="article-title-input"
                  type="text"
                  required
                  value={formValues.title}
                  onChange={(e) => setFormValues((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder={
                    isDoctorView
                      ? 'e.g. Doctor guidelines for emergency slot blocking & rescheduling'
                      : 'e.g. How to prepare for fasting blood sugar test & timings'
                  }
                  className="h-8.5 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 placeholder-slate-400 shadow-2xs transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="article-audience-select"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Target Support Queue <span className="text-rose-500">*</span>
                  </label>
                  <select
                    id="article-audience-select"
                    value={formValues.audience}
                    onChange={(e) =>
                      setFormValues((prev) => ({
                        ...prev,
                        audience: e.target.value as 'DOCTOR' | 'PATIENT' | 'ALL',
                      }))
                    }
                    className="h-8.5 w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 shadow-2xs transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                  >
                    <option value="DOCTOR">Doctor Support (Clinicians & Staff)</option>
                    <option value="PATIENT">Patient Support (Patients & Caretakers)</option>
                    <option value="ALL">All Support Queues (Universal)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="article-category-select"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Clinical Category <span className="text-rose-500">*</span>
                  </label>
                  <select
                    id="article-category-select"
                    value={formValues.category}
                    onChange={(e) =>
                      setFormValues((prev) => ({
                        ...prev,
                        category: e.target.value as TicketCategory,
                      }))
                    }
                    className="h-8.5 w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 shadow-2xs transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                  >
                    {activeCategoryList.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="article-status-select"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Publication Status <span className="text-rose-500">*</span>
                  </label>
                  <select
                    id="article-status-select"
                    value={formValues.status}
                    onChange={(e) =>
                      setFormValues((prev) => ({
                        ...prev,
                        status: e.target.value as 'DRAFT' | 'PUBLISHED' | 'ARCHIVED',
                      }))
                    }
                    className="h-8.5 w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 shadow-2xs transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                  >
                    <option value="PUBLISHED">Published (Active for AI &amp; Portal)</option>
                    <option value="DRAFT">Draft (Under Internal Review)</option>
                    <option value="ARCHIVED">Archived (Retired Article)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="article-slug-input"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Custom URL Slug (Optional)
                  </label>
                  <input
                    type="text"
                    id="article-slug-input"
                    value={formValues.slug}
                    onChange={(e) => setFormValues((prev) => ({ ...prev, slug: e.target.value }))}
                    placeholder="e.g. slot-blocking-guidelines"
                    className="h-8.5 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-800 placeholder-slate-400 shadow-2xs transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </DrawerSection>

          {/* Section 2: Clinical Content & AI Grounding */}
          <DrawerSection title="Content & AI Grounding Guidelines" className="kb-article-section">
            <div>
              <div className="mb-1.5 flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                <label
                  htmlFor="article-content-input"
                  className="text-xs font-semibold text-slate-700"
                >
                  Article Body &amp; Clinical Knowledge <span className="text-rose-500">*</span>
                </label>
                <span className="text-[11px] text-slate-400 sm:shrink-0">
                  Grounding text for AI Chatbot
                </span>
              </div>
              <textarea
                id="article-content-input"
                rows={8}
                required
                value={formValues.content}
                onChange={(e) => setFormValues((prev) => ({ ...prev, content: e.target.value }))}
                placeholder={
                  isDoctorView
                    ? 'Provide clear, unambiguous clinical protocols, cancellation cut-offs, settlement schedules, or EHR guidelines. The AI assistant uses this exact reference to answer doctor inquiries.'
                    : 'Provide clear, easy-to-read instructions for patients regarding appointments, fasting requirements, prescription downloads, or clinic directions. Used directly by the AI chatbot.'
                }
                className="w-full resize-y rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-800 placeholder-slate-400 shadow-2xs transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
              />
            </div>
          </DrawerSection>

          {/* Section 3: Keywords & Quick FAQ Card */}
          <DrawerSection title="Search Indexing & Quick Cards" className="kb-article-section">
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="article-keyword-input"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Search Keywords &amp; Aliases
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    id="article-keyword-input"
                    value={keywordInput}
                    onChange={(e) => setKeywordInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddKeyword();
                      }
                    }}
                    placeholder="Type keyword and press Enter or click Add Tag..."
                    className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 placeholder-slate-400 shadow-2xs transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddKeyword}
                    className="h-8 shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-100"
                  >
                    Add Tag
                  </button>
                </div>

                {formValues.keywords.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {formValues.keywords.map((kw) => (
                      <span
                        key={kw}
                        className="inline-flex items-center gap-1 rounded-md border border-blue-200/60 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700"
                      >
                        <span>{kw}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveKeyword(kw)}
                          className="cursor-pointer text-blue-500 hover:text-blue-800"
                          title="Remove tag"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-purple-200/80 bg-purple-50/40 p-3">
                <div className="min-w-0">
                  <span className="block flex items-center gap-1.5 text-xs font-bold text-purple-900">
                    <HelpCircle size={14} className="text-purple-600" />
                    <span>Promote to Quick FAQ Card</span>
                  </span>
                  <span className="mt-0.5 block text-[11px] text-purple-700">
                    {isDoctorView
                      ? 'Displays as a prominent quick-answer card in the Doctor Portal & App'
                      : 'Displays as a prominent quick-answer card in the Patient Support Center'}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={formValues.isFaq}
                  onChange={(e) => setFormValues((prev) => ({ ...prev, isFaq: e.target.checked }))}
                  className="h-4.5 w-4.5 shrink-0 cursor-pointer rounded border-purple-300 text-purple-600 focus:ring-purple-500"
                />
              </div>
            </div>
          </DrawerSection>
        </form>
      </Drawer>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteConfirmArticle)}
        title="Delete Knowledge Article"
        message={
          deleteConfirmArticle
            ? `Are you sure you want to delete "${deleteConfirmArticle.title}"? The AI Assistant, doctors, and patients will no longer be able to reference this article.`
            : ''
        }
        confirmLabel="Delete Article"
        onConfirm={async () => {
          if (!deleteConfirmArticle) return;
          await handleDeleteArticle(deleteConfirmArticle.id);
          setDeleteConfirmArticle(null);
        }}
        onClose={() => setDeleteConfirmArticle(null)}
      />
    </>
  );
}
