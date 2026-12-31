import type { LucideIcon } from 'lucide-react';
import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { initials } from '../../lib/format';
import { cx } from './primitives';
import type { ProfileRowData } from './ProfileDrawer';
import { ProfilePhoto } from './ProfilePhoto';

/*
 * A record's view drawer with a menu of its sections: a white header (picture, name, status
 * and a line of facts), a row of the record's actions, then a teal menu on the left that
 * scrolls the cards on the right to each section. Below md the menu becomes a row of chips.
 * Styles: `.sd-*` in ui.css.
 */

export interface SectionDrawerSection {
  id: string;
  /** Name in the menu, e.g. "Overview". */
  nav: string;
  /** Heading of the card; the menu name by default. */
  title?: ReactNode;
  icon: LucideIcon;
  /** A small figure beside the menu name, e.g. the number of variants. */
  count?: number | undefined;
  /** Right of the card's heading. */
  extra?: ReactNode;
  rows?: ProfileRowData[];
  children?: ReactNode;
}

export interface AttentionItem {
  label: string;
  /** What fixes it: a handler, or the id of the section to scroll to. */
  action?: { label: string; onClick: () => void } | { label: string; section: string } | undefined;
}

export interface SectionDrawerProps {
  onClose: () => void;
  /** Small heading over the name, e.g. "Medicine". */
  label: string;
  name: string;
  avatarSrc?: string | null | undefined;
  status?: { label: string; active: boolean } | undefined;
  /** Facts after the name, e.g. the code with its copy button and the category. */
  facts?: ReactNode[];
  /** The record's actions: the first is the main one. Close is added at the end. */
  actions?: ReactNode;
  /** The card at the top of the menu: a name over lines of facts. */
  summary?: { title: string; lines: string[] };
  /** Gaps in the record, each with a way to fix it. */
  attention?: AttentionItem[];
  sections: SectionDrawerSection[];
}

const isEmpty = (value: ReactNode) => value === null || value === undefined || value === '';

function Rows({ rows }: { rows: ProfileRowData[] }) {
  return (
    <dl className="sd-rows">
      {rows.map((row, i) => (
        // Labels may repeat, e.g. two strengths of one dosage form.
        <div key={`${i}:${row.label}`} className="sd-row">
          <dt>{row.label}</dt>
          <dd>
            <div className="sd-row-value">
              {isEmpty(row.value) ? (
                <span className="sd-row-empty">{row.empty ?? '—'}</span>
              ) : (
                row.value
              )}
              {row.action &&
                ('onClick' in row.action ? (
                  <button
                    type="button"
                    className="sd-link"
                    onClick={row.action.onClick}
                    aria-label={row.action.name}
                  >
                    {row.action.label}
                  </button>
                ) : (
                  <a
                    className="sd-link"
                    href={row.action.href}
                    aria-label={row.action.name}
                    {...(row.action.external && { target: '_blank', rel: 'noopener noreferrer' })}
                  >
                    {row.action.label}
                  </a>
                ))}
              {row.extra}
            </div>
            {!isEmpty(row.sub) && <div className="sd-row-sub">{row.sub}</div>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function SectionDrawer({
  onClose,
  label,
  name,
  avatarSrc,
  status,
  facts = [],
  actions,
  summary,
  attention = [],
  sections,
}: SectionDrawerProps) {
  const titleId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState(sections[0]?.id ?? '');
  const sectionKey = sections.map((s) => s.id).join('|');
  /**
   * The section picked in the menu. It stays marked while the pane scrolls to it, also when
   * the pane runs out of room first, until the user scrolls by hand.
   */
  const picked = useRef<string | null>(null);
  /** How far the section's card is below the top of the scrolled pane's content. */
  const offsetOf = (body: HTMLElement, el: HTMLElement) =>
    el.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.ui-overlay')) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // The menu follows the scroll: the last section whose top has passed the top of the pane.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const onScroll = () => {
      if (picked.current) return;
      const atEnd = body.scrollTop + body.clientHeight >= body.scrollHeight - 2;
      let current = sections[0]?.id ?? '';
      for (const s of sections) {
        const el = body.querySelector<HTMLElement>(`[data-section="${s.id}"]`);
        if (el && offsetOf(body, el) <= body.scrollTop + 24) current = s.id;
      }
      if (atEnd && body.scrollTop > 0) current = sections[sections.length - 1]?.id ?? current;
      setActiveId(current);
    };
    const byHand = () => {
      picked.current = null;
    };
    const inputs = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    body.addEventListener('scroll', onScroll, { passive: true });
    for (const name of inputs) body.addEventListener(name, byHand, { passive: true });
    return () => {
      body.removeEventListener('scroll', onScroll);
      for (const name of inputs) body.removeEventListener(name, byHand);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the ids are what matter
  }, [sectionKey]);

  const goTo = (id: string) => {
    picked.current = id;
    setActiveId(id);
    const body = bodyRef.current;
    const el = body?.querySelector<HTMLElement>(`[data-section="${id}"]`);
    if (!body || !el) return;
    // The first section goes back to the very top, with the attention bar above it.
    const top = id === sections[0]?.id ? 0 : Math.max(0, offsetOf(body, el) - 16);
    if (typeof body.scrollTo === 'function') body.scrollTo({ top, behavior: 'smooth' });
    else body.scrollTop = top;
  };

  const menu = (
    <nav className="sd-nav" aria-label={`${label} sections`}>
      {summary && (
        <div className="sd-summary">
          <div className="sd-summary-title">{summary.title}</div>
          {summary.lines.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </div>
      )}
      <ul>
        {sections.map((s) => {
          const Icon = s.icon;
          return (
            <li key={s.id}>
              <button
                type="button"
                className={cx('sd-nav-item', activeId === s.id && 'is-active')}
                aria-current={activeId === s.id ? 'true' : undefined}
                onClick={() => goTo(s.id)}
              >
                <Icon size={15} aria-hidden="true" />
                <span className="sd-nav-label">{s.nav}</span>
                {s.count !== undefined && <span className="sd-nav-count">{s.count}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  return createPortal(
    <>
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events */}
      <div className="ui-drawer-overlay" onClick={onClose} />
      <aside
        className="sd-drawer ui-theme-teal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="sd-head">
          <span className="sd-avatar">
            <ProfilePhoto src={avatarSrc} alt="" fallback={initials(name).charAt(0)} />
          </span>
          <div className="sd-head-text">
            <div className="sd-eyebrow">{label}</div>
            <div className="sd-title-line">
              <h2 id={titleId} className="sd-name">
                {name}
              </h2>
              {status && (
                <span className={cx('sd-status', status.active && 'is-active')}>
                  {status.label}
                </span>
              )}
            </div>
            {facts.length > 0 && (
              <div className="sd-facts">
                {facts.map((fact, i) => (
                  // Facts are short texts or a code with its copy button, in a fixed order.
                  <span key={i} className="sd-fact">
                    {fact}
                  </span>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            className="sd-close"
            onClick={onClose}
            aria-label="Close details"
            title="Close"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="sd-actions">
          {actions}
          <button type="button" className="sd-btn sd-btn-end" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="sd-main">
          {menu}
          <div ref={bodyRef} className="sd-body">
            {attention.length > 0 && (
              <section className="sd-attention" aria-label="Needs attention">
                <strong>
                  {attention.length} {attention.length === 1 ? 'item needs' : 'items need'}{' '}
                  attention
                </strong>
                {attention.map((item, i) => (
                  <span key={item.label} className="sd-attention-item">
                    {i > 0 && <span aria-hidden="true">·</span>}
                    {item.label}
                    {item.action && (
                      <button
                        type="button"
                        className="sd-link"
                        onClick={() => {
                          const { action } = item;
                          if (!action) return;
                          if ('section' in action) goTo(action.section);
                          else action.onClick();
                        }}
                      >
                        {item.action.label}
                      </button>
                    )}
                  </span>
                ))}
              </section>
            )}
            {sections.map((s) => (
              <section key={s.id} data-section={s.id} className="sd-card">
                <div className="sd-card-head">
                  <h3>{s.title ?? s.nav}</h3>
                  {s.extra}
                </div>
                {s.rows && s.rows.length > 0 && <Rows rows={s.rows} />}
                {s.children && <div className="sd-card-body">{s.children}</div>}
              </section>
            ))}
          </div>
        </div>
      </aside>
    </>,
    document.body,
  );
}
