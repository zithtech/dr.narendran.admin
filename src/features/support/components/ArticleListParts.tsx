import { BookOpen, Pencil, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react';

import { ChangeCell, lastChangeOf, NetworkNameCell } from '../../../components/NetworkListParts';
import { RecordAction, RecordCard, TwoLineCell } from '../../../components/RecordCard';
import { StatusPill } from '../../../components/ui/CommonTable';
import type { Column } from '../../../components/ui/DataView';
import { Badge } from '../../../components/ui/primitives';
import { filled, formatExportDate, timeAgo } from '../../../lib/format';
import { ARTICLE_STATUS_LABELS, labelOf } from '../lib/supportLabels';
import type { SupportKnowledgeArticle } from '../types/support';

/** Columns, cells and card of the knowledge base list. */

type Article = SupportKnowledgeArticle;

const STATUS_TONES = { PUBLISHED: 'green', DRAFT: 'amber', ARCHIVED: 'gray' } as const;

export const slugOf = (a: Article) =>
  `/${filled(a.slug) ?? a.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

export const statusOf = (a: Article) => labelOf(ARTICLE_STATUS_LABELS, a.status);

export const ArticleStatusPill = ({ article: a }: { article: Article }) => (
  <StatusPill label={statusOf(a)} tone={STATUS_TONES[a.status] ?? 'gray'} />
);

function Keywords({ article: a }: { article: Article }) {
  const keywords = a.keywords ?? [];
  if (keywords.length === 0) return <span className="ui-muted">No keywords</span>;
  return (
    <div className="flex max-w-56 min-w-0 items-center gap-1" title={keywords.join(', ')}>
      {keywords.slice(0, 2).map((keyword) => (
        <span
          key={keyword}
          className="min-w-0 truncate rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] text-slate-600"
        >
          {keyword}
        </span>
      ))}
      {keywords.length > 2 && (
        <span className="shrink-0 text-[10.5px] text-slate-500">+{keywords.length - 2}</span>
      )}
    </div>
  );
}

export function Feedback({ article: a }: { article: Article }) {
  const helpful = a.helpful_count || 0;
  const notHelpful = a.unhelpful_count || 0;
  return (
    <span className="inline-flex items-center gap-2.5 font-medium tabular-nums">
      <span className="inline-flex items-center gap-1 text-emerald-700" title="Helpful">
        <ThumbsUp size={12} aria-label="Helpful" />
        {helpful}
      </span>
      <span className="inline-flex items-center gap-1 text-rose-600" title="Not helpful">
        <ThumbsDown size={12} aria-label="Not helpful" />
        {notHelpful}
      </span>
    </span>
  );
}

export interface ArticleActionHandlers {
  /** Left out when the user may not edit (or delete) articles. */
  onEdit?: ((a: Article) => void) | undefined;
  onDelete?: ((a: Article) => void) | undefined;
}

export function ArticleActions({
  article: a,
  actions: { onEdit, onDelete },
}: {
  article: Article;
  actions: ArticleActionHandlers;
}) {
  return (
    <div className="flex items-center justify-end gap-1">
      {onEdit && <RecordAction icon={Pencil} label={`Edit ${a.title}`} onClick={() => onEdit(a)} />}
      {onDelete && (
        <RecordAction
          icon={Trash2}
          label={`Delete ${a.title}`}
          iconClassName="text-rose-600"
          onClick={() => onDelete(a)}
        />
      )}
    </div>
  );
}

export const articleProfile = (a: Article) => ({
  name: a.title,
  sub: slugOf(a),
  status: { label: statusOf(a), active: a.status === 'PUBLISHED' },
});

export const ARTICLE_COLUMN_GROUPS = [
  { id: 'article', label: 'Article', description: 'What it is about and how it is found.' },
  { id: 'record', label: 'Status & feedback', description: 'Status, ratings and changes.' },
];

export const articleColumns = (
  categoryLabel: (category: string) => string,
): Column<Article>[] => [
  {
    id: 'title',
    header: 'Article',
    group: 'article',
    hideable: false,
    sort: (a) => a.title.toLowerCase(),
    exportAs: [
      { header: 'Title', value: (a) => a.title },
      { header: 'Slug', value: (a) => a.slug },
    ],
    // The header of the view drawer has both.
    viewAs: () => [],
    cell: (a, openView) => (
      <div className="max-w-72 2xl:max-w-96">
        <NetworkNameCell name={a.title} sub={slugOf(a)} {...(openView && { onOpen: openView })} />
      </div>
    ),
  },
  {
    id: 'type',
    header: 'Type',
    group: 'article',
    hideBelow: 'lg',
    sort: (a) => (a.is_faq ? 0 : 1),
    exportValue: (a) => (a.is_faq ? 'FAQ card' : 'Guide'),
    cell: (a) => (
      <Badge tone={a.is_faq ? 'violet' : 'neutral'}>{a.is_faq ? 'FAQ card' : 'Guide'}</Badge>
    ),
  },
  {
    id: 'category',
    header: 'Category',
    group: 'article',
    sort: (a) => categoryLabel(a.category).toLowerCase(),
    exportValue: (a) => categoryLabel(a.category),
    cell: (a) => <TwoLineCell main={categoryLabel(a.category)} className="max-w-44 2xl:max-w-64" />,
  },
  {
    id: 'keywords',
    header: 'Keywords',
    group: 'article',
    hideBelow: 'xl',
    exportValue: (a) => (a.keywords ?? []).join('; '),
    viewAs: (a) => [
      { label: 'Keywords', value: (a.keywords ?? []).join(', '), empty: 'No keywords' },
    ],
    cell: (a) => <Keywords article={a} />,
  },
  {
    id: 'status',
    header: 'Status',
    group: 'record',
    sort: statusOf,
    exportValue: statusOf,
    cell: (a) => <ArticleStatusPill article={a} />,
  },
  {
    id: 'feedback',
    header: 'Feedback',
    group: 'record',
    hideBelow: 'lg',
    sort: (a) => a.helpful_count || 0,
    exportAs: [
      { header: 'Helpful', value: (a) => a.helpful_count || 0 },
      { header: 'Not Helpful', value: (a) => a.unhelpful_count || 0 },
    ],
    viewAs: (a) => [{ label: 'Feedback', value: <Feedback article={a} /> }],
    cell: (a) => <Feedback article={a} />,
  },
  {
    id: 'updated_at',
    header: 'Last activity',
    group: 'record',
    hideBelow: 'xl',
    sort: (a) => new Date(lastChangeOf(a)).getTime(),
    exportValue: (a) => formatExportDate(lastChangeOf(a), true),
    cell: (a) => <ChangeCell record={a} noun="Article" />,
  },
];

export function ArticleCard({
  article: a,
  category,
  actions,
  onOpen,
  isActive,
}: {
  article: Article;
  category: string;
  actions: ArticleActionHandlers;
  onOpen: () => void;
  isActive: boolean;
}) {
  return (
    <RecordCard
      testId={`article-card-${a.id}`}
      icon={BookOpen}
      name={a.title}
      sub={slugOf(a)}
      badge={
        <>
          <ArticleStatusPill article={a} />
          {a.is_faq && <Badge tone="violet">FAQ card</Badge>}
        </>
      }
      details={[
        { label: 'Category', value: category },
        { label: 'Feedback', value: <Feedback article={a} /> },
      ]}
      footer={`${lastChangeOf(a) === a.created_at ? 'Added' : 'Updated'} ${timeAgo(lastChangeOf(a))}`}
      isActive={isActive}
      onOpen={onOpen}
      actions={<ArticleActions article={a} actions={actions} />}
    >
      <div className="text-[11px]">
        <Keywords article={a} />
      </div>
    </RecordCard>
  );
}
