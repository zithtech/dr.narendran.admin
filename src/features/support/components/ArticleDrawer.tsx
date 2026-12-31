import { BookOpen, FileText, History, Pencil, Tags, ThumbsUp, Trash2 } from 'lucide-react';

import { CopyableCode } from '../../../components/ui/CopyableCode';
import { Badge } from '../../../components/ui/primitives';
import { type AttentionItem, SectionDrawer } from '../../../components/ui/SectionDrawer';
import { formatDate, timeAgo } from '../../../lib/format';
import type { SupportKnowledgeArticle } from '../types/support';
import { ArticleStatusPill, Feedback, slugOf, statusOf } from './ArticleListParts';

/** One knowledge base article: details, its text, keywords, feedback, then its record. */
export function ArticleDrawer({
  article: a,
  category,
  onClose,
  onEdit,
  onDelete,
}: {
  article: SupportKnowledgeArticle;
  /** The category as the page words it. */
  category: string;
  onClose: () => void;
  onEdit?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
}) {
  const keywords = a.keywords ?? [];
  const helpful = a.helpful_count || 0;
  const notHelpful = a.unhelpful_count || 0;
  const ratings = helpful + notHelpful;
  const type = a.is_faq ? 'FAQ card' : 'Guide';
  const edit = (label: string) => (onEdit ? { label, onClick: onEdit } : undefined);

  const attention: AttentionItem[] = [];
  if (a.status === 'DRAFT')
    attention.push({ label: 'Draft: not shown to users yet', action: edit('Publish') });
  if (a.status === 'ARCHIVED') attention.push({ label: 'Archived: hidden from users' });
  if (keywords.length === 0) attention.push({ label: 'No keywords', action: edit('Add keywords') });
  if (notHelpful > helpful)
    attention.push({ label: 'Readers mostly find it not helpful', action: edit('Improve it') });

  return (
    <SectionDrawer
      onClose={onClose}
      label="Knowledge article"
      name={a.title}
      status={{ label: statusOf(a), active: a.status === 'PUBLISHED' }}
      facts={[<CopyableCode key="slug" code={slugOf(a)} label="article link" />, type, category]}
      actions={
        <>
          {onEdit && (
            <button type="button" className="sd-btn is-primary" onClick={onEdit}>
              <Pencil size={15} aria-hidden="true" />
              Edit article
            </button>
          )}
          {onDelete && (
            <button type="button" className="sd-btn is-danger" onClick={onDelete}>
              <Trash2 size={15} aria-hidden="true" />
              Delete
            </button>
          )}
        </>
      }
      summary={{ title: a.title, lines: [`${type} · ${statusOf(a)}`, category] }}
      attention={attention}
      sections={[
        {
          id: 'overview',
          nav: 'Overview',
          title: 'Article details',
          icon: BookOpen,
          rows: [
            { label: 'Title', value: a.title },
            { label: 'Link', value: slugOf(a) },
            {
              label: 'Type',
              value: <Badge tone={a.is_faq ? 'violet' : 'neutral'}>{type}</Badge>,
            },
            { label: 'Category', value: category },
            { label: 'Status', value: <ArticleStatusPill article={a} /> },
          ],
        },
        {
          id: 'text',
          nav: 'Article text',
          title: 'Article text',
          icon: FileText,
          children: (
            <p className="m-0 leading-relaxed wrap-anywhere whitespace-pre-wrap text-slate-800">
              {a.content}
            </p>
          ),
        },
        {
          id: 'keywords',
          nav: 'Keywords',
          title: `Keywords (${keywords.length})`,
          icon: Tags,
          count: keywords.length,
          children: keywords.length ? (
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Keywords">
              {keywords.map((k) => (
                <li key={k}>
                  <Badge>{k}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0">No keywords yet. The AI assistant finds articles by them.</p>
          ),
        },
        {
          id: 'feedback',
          nav: 'Feedback',
          title: 'Feedback',
          icon: ThumbsUp,
          rows: [
            { label: 'Ratings', value: <Feedback article={a} /> },
            {
              label: 'Found it helpful',
              value: ratings ? `${Math.round((helpful / ratings) * 100)}%` : undefined,
              empty: 'No ratings yet',
              sub: ratings ? `${ratings} ${ratings === 1 ? 'rating' : 'ratings'}` : undefined,
            },
          ],
        },
        {
          id: 'record',
          nav: 'Record',
          title: 'Status & changes',
          icon: History,
          rows: [
            { label: 'Status', value: statusOf(a) },
            { label: 'Added on', value: formatDate(a.created_at) },
            {
              label: 'Last updated',
              value: a.updated_at && formatDate(a.updated_at),
              sub: a.updated_at && timeAgo(a.updated_at),
            },
          ],
        },
      ]}
    />
  );
}
