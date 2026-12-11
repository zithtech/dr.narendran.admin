import {
  Archive,
  BookOpen,
  CircleCheck,
  CircleHelp,
  Clock,
  Hourglass,
  Inbox,
  MessageSquare,
  PencilLine,
  ThumbsUp,
  UserX,
} from 'lucide-react';

import type { StatItem } from '../../../components/ui/StatStrip';
import type { Counts } from '../../../hooks/useCountedServerResource';
import type { SupportKnowledgeArticle, TicketStatus } from '../types/support';
import type { SupportAudience } from './supportLabels';

export type TicketCounts = Counts<
  | 'total'
  | 'open'
  | 'inProgress'
  | 'waitingForDoctor'
  | 'waitingForPatient'
  | 'unassigned'
  | 'resolvedToday'
>;

export const NO_TICKET_COUNTS: TicketCounts = {
  total: null,
  open: null,
  inProgress: null,
  waitingForDoctor: null,
  waitingForPatient: null,
  unassigned: null,
  resolvedToday: null,
};

/** Props of a card that filters the list: clicking the applied one shows everything again. */
const filterCard = <V extends string>(own: V, applied: V | '', apply: (value: V | '') => void) => ({
  selected: applied === own,
  onSelect: () => apply(applied === own ? '' : own),
});

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export function ticketStats(
  counts: TicketCounts,
  audience: SupportAudience,
  status: TicketStatus | '',
  onStatusChange: (status: TicketStatus | '') => void,
): StatItem[] {
  const { total, open, waitingForDoctor, waitingForPatient } = counts;
  const bothWaiting =
    waitingForDoctor === null || waitingForPatient === null
      ? null
      : waitingForDoctor + waitingForPatient;
  const waiting: Record<SupportAudience, Omit<StatItem, 'id' | 'icon'>> = {
    DOCTOR: {
      label: 'Awaiting doctor',
      value: waitingForDoctor,
      note: 'Doctor has to reply',
      ...filterCard('WAITING_FOR_DOCTOR', status, onStatusChange),
    },
    PATIENT: {
      label: 'Awaiting patient',
      value: waitingForPatient,
      note: 'Patient has to reply',
      ...filterCard('WAITING_FOR_PATIENT', status, onStatusChange),
    },
    // Two statuses at once, which the API cannot filter by; the status filter offers each.
    ALL: {
      label: 'Awaiting reply',
      value: bothWaiting,
      note:
        bothWaiting === null
          ? 'Not available'
          : `${waitingForDoctor} doctor, ${waitingForPatient} patient`,
    },
  };
  return [
    {
      id: 'total',
      label: 'Total tickets',
      value: total,
      note: 'In every status',
      icon: MessageSquare,
    },
    {
      id: 'open',
      label: 'Open tickets',
      value: open,
      note:
        open === null || total === null ? 'Not available' : `${percent(open, total)}% of tickets`,
      icon: Inbox,
      ...filterCard('OPEN', status, onStatusChange),
    },
    {
      id: 'in-progress',
      label: 'In progress',
      value: counts.inProgress,
      note: 'Being worked on',
      icon: Clock,
      ...filterCard('IN_PROGRESS', status, onStatusChange),
    },
    { id: 'waiting', icon: Hourglass, ...waiting[audience] },
    {
      id: 'unassigned',
      label: 'Unassigned',
      value: counts.unassigned,
      note: 'Unresolved, no agent',
      icon: UserX,
      tone: 'attention',
    },
    {
      id: 'resolved-today',
      label: 'Resolved today',
      value: counts.resolvedToday,
      note: 'Since midnight',
      icon: CircleCheck,
    },
  ];
}

/** What the article cards and the toolbar select narrow the list to. */
export type ArticleView = 'FAQ' | SupportKnowledgeArticle['status'];

export const inArticleView = (a: SupportKnowledgeArticle, view: string) =>
  view === 'FAQ' ? a.is_faq : a.status === view;

export function articleStats(
  articles: SupportKnowledgeArticle[],
  view: ArticleView | '',
  onViewChange: (view: ArticleView | '') => void,
): StatItem[] {
  const count = (own: ArticleView) => articles.filter((a) => inArticleView(a, own)).length;
  const sum = (key: 'helpful_count' | 'not_helpful_count') =>
    articles.reduce((total, a) => total + (a[key] || 0), 0);
  const published = count('PUBLISHED');
  const helpful = sum('helpful_count');
  const notHelpful = sum('not_helpful_count');
  const ratings = helpful + notHelpful;
  return [
    {
      id: 'total',
      label: 'Total articles',
      value: articles.length,
      note: 'Guides and FAQs',
      icon: BookOpen,
    },
    {
      id: 'faq',
      label: 'FAQ cards',
      value: count('FAQ'),
      note: 'Shown as quick answers',
      icon: CircleHelp,
      ...filterCard('FAQ', view, onViewChange),
    },
    {
      id: 'published',
      label: 'Published',
      value: published,
      note: `${percent(published, articles.length)}% of articles`,
      icon: CircleCheck,
      ...filterCard('PUBLISHED', view, onViewChange),
    },
    {
      id: 'drafts',
      label: 'Drafts',
      value: count('DRAFT'),
      note: 'Not published yet',
      icon: PencilLine,
      ...filterCard('DRAFT', view, onViewChange),
    },
    {
      id: 'archived',
      label: 'Archived',
      value: count('ARCHIVED'),
      note: 'No longer used',
      icon: Archive,
      ...filterCard('ARCHIVED', view, onViewChange),
    },
    {
      id: 'ratings',
      label: 'Helpful ratings',
      value: helpful,
      note: ratings ? `${percent(helpful, ratings)}% of ${ratings} ratings` : 'No ratings yet',
      icon: ThumbsUp,
    },
  ];
}
