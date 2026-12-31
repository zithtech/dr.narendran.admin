import { App } from 'antd';
import { BookOpen } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';

import { DataView, type Facet } from '../../../components/ui/DataView';
import { ConfirmDialog } from '../../../components/ui/Modal';
import { QuickSelect } from '../../../components/ui/QuickSelect';
import { StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import { usePagedResource } from '../../../hooks/usePagedResource';
import { getErrorMessage } from '../../../utils/errors';
import { adminSupportApi } from '../api/adminSupportApi';
import { ArticleDrawer } from '../components/ArticleDrawer';
import { ArticleFormDrawer } from '../components/ArticleFormDrawer';
import {
  ARTICLE_COLUMN_GROUPS,
  ArticleActions,
  ArticleCard,
  articleColumns,
} from '../components/ArticleListParts';
import { ARTICLE_STATUS_LABELS, labelOf, type SupportAudience } from '../lib/supportLabels';
import { articleStats, type ArticleView } from '../lib/supportStats';
import type { SupportKnowledgeArticle, TicketCategory } from '../types/support';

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

  const resource = usePagedResource<SupportKnowledgeArticle>('admin/support/articles', 'articles');
  const [view, setView] = useState<ArticleView | ''>('');

  /** What the form drawer is open for: an article, or null for a new one. */
  const [editing, setEditing] = useState<{ article: SupportKnowledgeArticle | null } | null>(null);

  const [viewingId, setViewingId] = useState<string | null>(null);
  const viewing = viewingId ? (resource.items.find((a) => a.id === viewingId) ?? null) : null;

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
          a.helpful_count || a.unhelpful_count
            ? a.unhelpful_count > a.helpful_count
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

  const handleDeleteArticle = async (id: string) => {
    try {
      await adminSupportApi.deleteArticle(id);
      void message.success('Article removed successfully');
      setEditing(null);
      setViewingId(null);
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
  const openEditor = (article: SupportKnowledgeArticle) => setEditing({ article });
  const actions = {
    onEdit: isUpdatable ? openEditor : undefined,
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
  const activeId = viewingId ?? editing?.article?.id ?? null;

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
                items={articleStats(resource.server, view, setView)}
                loading={resource.loading && !resource.syncedAt}
              />
            )}
            <QuickSelect placement="phone" {...quickSelect} />
          </>
        }
        searchPlaceholder={SEARCH_PLACEHOLDERS[audience]}
        facets={facets}
        dateOf={(a) => a.updated_at || a.created_at}
        dateLabel="Updated"
        activeTab={view}
        onTabChange={() => setView('')}
        scope={view}
        toolbarExtra={<QuickSelect placement="toolbar" {...quickSelect} />}
        columnGroups={ARTICLE_COLUMN_GROUPS}
        columns={articleColumns(formatCategory)}
        createLabel={createLabel}
        onCreate={() => setEditing({ article: null })}
        canCreate={isCreatable}
        canUpdate={isUpdatable}
        canDelete={isDeletable}
        nameOf={(a) => a.title}
        onRowClick={(a) => setViewingId(a.id)}
        {...(isUpdatable && { onEdit: openEditor })}
        activeId={activeId}
        rowActions={(a) => <ArticleActions article={a} actions={actions} />}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(a, h) => (
          <ArticleCard
            key={a.id}
            article={a}
            category={formatCategory(a.category)}
            actions={actions}
            onOpen={h.onView}
            isActive={activeId === a.id}
          />
        )}
        emptyTitle="No articles yet"
        emptyHint="Articles and FAQs written here are also used by the AI assistant."
      />

      {viewing && (
        <ArticleDrawer
          article={viewing}
          category={formatCategory(viewing.category)}
          onClose={() => setViewingId(null)}
          // The form opens in place of the details.
          onEdit={
            isUpdatable
              ? () => {
                  setViewingId(null);
                  openEditor(viewing);
                }
              : undefined
          }
          onDelete={isDeletable ? () => setDeleteConfirmArticle(viewing) : undefined}
        />
      )}

      {editing && (
        <ArticleFormDrawer
          article={editing.article}
          audience={audience}
          categories={activeCategoryList}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void resource.refresh();
          }}
          onDelete={isDeletable ? setDeleteConfirmArticle : undefined}
        />
      )}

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
