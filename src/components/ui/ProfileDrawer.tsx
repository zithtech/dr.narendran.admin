import type { ReactNode } from 'react';

import { type AddressFields, addressLines } from '../../lib/address';
import { initials } from '../../lib/format';
import { CopyableCode } from './CopyableCode';
import { Drawer, type DrawerProps } from './Drawer';
import { cx } from './primitives';
import { ProfilePhoto } from './ProfilePhoto';

/**
 * The view drawer of a record: its name on a teal header, then cards of labelled rows, with the
 * ways to reach it first. Styles: `.profile-*` in ui.css.
 */

type Text = string | null | undefined;

/** Who or what the drawer is about. */
export interface ViewProfile {
  name: string;
  /** Code or other short text under the name. */
  sub?: Text;
  avatarSrc?: Text;
  /** Left out for records that have no such state. */
  status?: { label: string; active: boolean } | undefined;
}

export interface ProfileRowData {
  label: string;
  /** Empty values read as `empty`. */
  value: ReactNode;
  sub?: ReactNode;
  empty?: string;
  /** One or two letters in the circle; by default the first two of the label. */
  mark?: string;
  action?:
    | { label: string; name: string; href: string; external?: boolean }
    | { label: string; name: string; onClick: () => void }
    | undefined;
  /** Controls at the end of the row, where one `action` is not enough. */
  extra?: ReactNode;
  /** A way to reach the record: listed in the "Reach out" card. */
  reach?: boolean;
}

export const activeStatus = (active: boolean) => ({
  label: active ? 'Active' : 'Inactive',
  active,
});

/* ── Rows every record has in common ── */

export function phoneRow(phone: Text, label = 'Phone'): ProfileRowData {
  const number = phone?.trim();
  return {
    label,
    mark: 'Ph',
    reach: true,
    empty: 'Not added',
    value: number && <CopyableCode code={number} label={label.toLowerCase()} />,
    action: number
      ? { label: 'Call', name: `Call ${number}`, href: `tel:${number.replace(/[^\d+]/g, '')}` }
      : undefined,
  };
}

export function emailRow(email: Text, label = 'Email'): ProfileRowData {
  const address = email?.trim();
  return {
    label,
    mark: '@',
    reach: true,
    empty: 'Not added',
    value: address && <CopyableCode code={address} label={label.toLowerCase()} />,
    action: address
      ? { label: 'Send', name: `Send an email to ${address}`, href: `mailto:${address}` }
      : undefined,
  };
}

/** Street over city. "Map" only when the record has a map link saved. */
export function addressRow(
  place: AddressFields,
  mapLink?: Text,
  label = 'Address',
): ProfileRowData {
  const { main, sub } = addressLines(place);
  const href = mapLink?.trim();
  return {
    label,
    reach: true,
    empty: 'Not added',
    value: main,
    sub,
    action: href ? { label: 'Map', name: 'Open in Google Maps', href, external: true } : undefined,
  };
}

/* ── Parts ── */

const MARKS: Record<string, string> = { 'Member for': 'Nw', 'Last activity': 'Up' };

function markOf(label: string): string {
  const letters = label.replace(/[^\p{L}\p{N}]/gu, '');
  return MARKS[label] ?? letters.charAt(0).toUpperCase() + letters.charAt(1).toLowerCase();
}

function RowAction({ action }: { action: NonNullable<ProfileRowData['action']> }) {
  const text = (
    <>
      {action.label} <span aria-hidden="true">›</span>
    </>
  );
  return 'href' in action ? (
    <a
      className="profile-row-action"
      href={action.href}
      aria-label={action.name}
      {...(action.external && { target: '_blank', rel: 'noopener noreferrer' })}
    >
      {text}
    </a>
  ) : (
    <button
      type="button"
      className="profile-row-action"
      onClick={action.onClick}
      aria-label={action.name}
    >
      {text}
    </button>
  );
}

const isEmpty = (value: ReactNode) => value === null || value === undefined || value === '';

/** A titled card; `rows` first, then anything else. Without either it is left out. */
export function ProfileSection({
  title,
  extra,
  rows = [],
  children,
}: {
  title: ReactNode;
  /** Right of the title, e.g. a button. */
  extra?: ReactNode;
  rows?: ProfileRowData[];
  children?: ReactNode;
}) {
  if (rows.length === 0 && !children) return null;
  return (
    <section className="profile-card">
      <div className="profile-card-head">
        <h3>{title}</h3>
        {extra}
      </div>
      {rows.length > 0 && (
        <dl className="profile-rows">
          {rows.map((row, i) => (
            // Labels may repeat, e.g. two strengths of one dosage form.
            <div key={`${i}:${row.label}`} className="profile-row">
              <span className="profile-row-mark" aria-hidden="true">
                {row.mark ?? markOf(row.label)}
              </span>
              <div className="profile-row-text">
                <dt>{row.label}</dt>
                <dd>
                  {isEmpty(row.value) ? (
                    <span className="profile-row-empty">{row.empty ?? '—'}</span>
                  ) : (
                    row.value
                  )}
                  {!isEmpty(row.sub) && <div className="profile-row-sub">{row.sub}</div>}
                </dd>
              </div>
              {row.action && <RowAction action={row.action} />}
              {row.extra}
            </div>
          ))}
        </dl>
      )}
      {children && <div className="profile-card-body">{children}</div>}
    </section>
  );
}

/** Picture, name, code and status. All inline elements, so that it may stand in a heading. */
export function ProfileHero({ name, sub, avatarSrc, status }: ViewProfile) {
  return (
    <span className="profile-hero">
      <span className="profile-avatar">
        <ProfilePhoto src={avatarSrc} alt="" fallback={initials(name).charAt(0)} />
      </span>
      <span className="profile-name">{name}</span>
      {Boolean(sub ?? status) && (
        <span className="profile-sub">
          {sub && <span>{sub}</span>}
          {sub && status && <span aria-hidden="true">·</span>}
          {status && (
            <span className={cx('profile-status', status.active && 'is-active')}>
              {status.label}
            </span>
          )}
        </span>
      )}
    </span>
  );
}

export function ProfileDrawer({
  profile,
  footer,
  ...rest
}: Omit<DrawerProps, 'hero' | 'pinHero' | 'title' | 'className' | 'size' | 'width'> & {
  profile: ViewProfile;
}) {
  return (
    <Drawer
      {...rest}
      className="profile-drawer"
      pinHero
      hero={<ProfileHero {...profile} />}
      footer={<div className="profile-foot">{footer}</div>}
    />
  );
}
