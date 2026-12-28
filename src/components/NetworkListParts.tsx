import {
  ExternalLink,
  Eye,
  type LucideIcon,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Trash2,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { type AddressFields, addressLines } from '../lib/address';
import { initials, timeAgo } from '../lib/format';
import { CopyableCode } from './ui/CopyableCode';
import { PrimaryCell } from './ui/DataView';
import { ActivityCell, cx, StatusDot } from './ui/primitives';
import { ProfilePhoto } from './ui/ProfilePhoto';

/**
 * Cells and card shared by the Network lists: Hospitals, Branches, Linked Labs, Linked
 * Medicals, Referrals and Alliances.
 */

type Text = string | null | undefined;

/** Name with the record's code, or another short text, under it. */
export function NetworkNameCell({
  name,
  code,
  codeLabel = 'code',
  sub,
  avatarSrc,
  onOpen,
}: {
  name: string;
  code?: string;
  /** What the copy button copies, e.g. "hospital code". */
  codeLabel?: string;
  sub?: string | undefined;
  avatarSrc?: Text;
  /** Left out when the user may not open the record. */
  onOpen?: (() => void) | undefined;
}) {
  return (
    <PrimaryCell
      name={name}
      nameClassName={cx(
        'pb-0.5 text-sm',
        onOpen && 'underline decoration-slate-400 underline-offset-3 hover:decoration-current',
      )}
      sub={
        code ? (
          <span className="block min-w-36 font-mono font-semibold text-[#1447e6]">
            <CopyableCode code={code} label={codeLabel} className="flex! h-4" />
          </span>
        ) : (
          sub && <span className="block truncate leading-4">{sub}</span>
        )
      }
      avatarSrc={avatarSrc}
      onOpen={onOpen}
    />
  );
}

function MapAnchor({ href, name }: { href: string; name: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#1447e6]! hover:underline"
      title="Open in Google Maps"
      aria-label={`Open ${name} in Google Maps`}
    >
      <span>Map</span>
      <ExternalLink size={10} aria-hidden="true" />
    </a>
  );
}

/** Street above, city below; long ones are cut off with the full text as a tooltip. */
export function AddressCell({
  place,
  mapLink,
}: {
  place: AddressFields & { name: string };
  mapLink?: Text;
}) {
  const { main, sub, full } = addressLines(place);
  return (
    <div className="flex items-center gap-2">
      <div className="max-w-48 min-w-0 2xl:max-w-64" title={full}>
        {main ? (
          <div className="truncate" style={{ fontWeight: 500, color: 'var(--ui-text)' }}>
            {main}
          </div>
        ) : (
          <span className="ui-muted">No address</span>
        )}
        {sub && <div className="ui-cell-sub truncate">{sub}</div>}
      </div>
      {mapLink && <MapAnchor href={mapLink} name={place.name} />}
    </div>
  );
}

interface Dated {
  created_at: string;
  updated_at?: string;
}

export const lastChangeOf = (r: Dated): string =>
  r.updated_at && r.updated_at !== r.created_at ? r.updated_at : r.created_at;

/** "Lab updated / 2 days ago", or "Lab added" when it was never changed. */
export function ChangeCell({ record: r, noun }: { record: Dated; noun: string }) {
  const changed = lastChangeOf(r) !== r.created_at;
  return (
    <ActivityCell
      label={`${noun} ${changed ? 'updated' : 'added'}`}
      when={timeAgo(lastChangeOf(r))}
    />
  );
}

/** "09:00 - 18:00", or undefined when no opening hours are set. */
export const hoursOf = (r: { start_time: Text; end_time: Text }): string | undefined =>
  r.start_time && r.end_time ? `${r.start_time} - ${r.end_time}` : undefined;

const ICON_BUTTON =
  'ui-tap inline-flex cursor-pointer items-center justify-center rounded-md border border-slate-200 p-1.5 text-slate-500 transition-colors';

/** What DataView hands to its card renderer. */
interface CardHelpers {
  isSel: boolean;
  toggleRow: () => void;
  onEdit?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  onView?: (() => void) | undefined;
  isUpdateAllowed: boolean;
  isDeleteAllowed: boolean;
  showCheckCol: boolean;
}

/** One record in the Cards view; the same build as PatientCard and DoctorCard. */
export function NetworkCard({
  testId,
  record: r,
  noun,
  icon: Icon,
  avatarSrc,
  code,
  codeLabel = 'code',
  sub,
  details,
  phone,
  email,
  mapLink,
  children,
  helpers: h,
  onOpen,
  onView,
}: {
  testId: string;
  record: Dated & AddressFields & { name: string; status: string };
  /** For tooltips, e.g. "Hospital". */
  noun: string;
  /** Shown as the picture; without it the record's photo or initials. */
  icon?: LucideIcon;
  avatarSrc?: Text;
  code?: string;
  codeLabel?: string;
  sub?: string | undefined;
  /** The two boxes under the name. */
  details: [CardDetail, CardDetail];
  phone: Text;
  /** Leave out for records that have no email field. */
  email?: Text;
  mapLink?: Text;
  /** Extra rows above the footer. */
  children?: ReactNode;
  helpers: CardHelpers;
  /** Clicking the card; left out when the user may not open the record. */
  onOpen?: (() => void) | undefined;
  /** Adds a "View details" button. */
  onView?: () => void;
}) {
  const address = addressLines(r).full;
  const changed = lastChangeOf(r) !== r.created_at;
  const viewAction = onView ?? h.onView;

  return (
    // The buttons inside are the keyboard route; the card is a bigger click target.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      data-testid={testId}
      className={cx(
        'flex w-full min-w-0 flex-col justify-between space-y-3 rounded-xl border bg-white p-3.5 shadow-2xs transition-colors',
        onOpen && 'cursor-pointer',
        h.isSel
          ? 'border-blue-500 ring-1 ring-blue-200'
          : 'border-slate-200/90 hover:border-slate-300',
      )}
      onClick={onOpen}
    >
      <div className="min-w-0 space-y-3">
        <div className="flex min-w-0 items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {h.showCheckCol && (
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300"
                checked={h.isSel}
                onChange={h.toggleRow}
                onClick={(e) => e.stopPropagation()}
                aria-label={`Select ${r.name}`}
              />
            )}
            <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full border border-slate-200 bg-linear-to-br from-emerald-500 to-teal-600 text-xs font-bold text-white">
              {Icon ? (
                <Icon size={17} aria-hidden="true" />
              ) : (
                <ProfilePhoto
                  src={avatarSrc}
                  alt={r.name}
                  className="h-full w-full object-cover"
                  fallback={initials(r.name)}
                />
              )}
            </div>
            <div className="min-w-0">
              <h4 className="truncate text-xs font-bold text-slate-900 sm:text-sm" title={r.name}>
                {r.name}
              </h4>
              {code && (
                <div className="mt-0.5">
                  <CopyableCode
                    code={code}
                    label={codeLabel}
                    codeClassName="text-[10.5px] font-mono font-bold text-[#1447e6] bg-[#eff6ff] px-2 py-0.5 rounded border border-[#bedbff]/80"
                  />
                </div>
              )}
              {sub && (
                <span className="block truncate text-[11px] text-slate-500" title={sub}>
                  {sub}
                </span>
              )}
            </div>
          </div>
          <StatusDot active={r.status === 'ACTIVE'} />
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2 text-[11px]">
          {details.map((d) => (
            <div key={d.label} className="min-w-0">
              <span className="block text-[10px] text-slate-500">{d.label}</span>
              <span className="block truncate font-medium text-slate-800" title={d.value}>
                {d.value}
              </span>
              {d.sub && (
                <span className="block truncate text-[10px] text-slate-500" title={d.sub}>
                  {d.sub}
                </span>
              )}
            </div>
          ))}
        </div>

        <div className="flex min-w-0 flex-col gap-1 text-[11px] text-slate-600">
          {phone && (
            <div className="flex min-w-0 items-center gap-1.5">
              <Phone size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
              <a
                href={`tel:${phone}`}
                className="truncate text-slate-700! hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {phone}
              </a>
            </div>
          )}
          {email && (
            <div className="flex min-w-0 items-center gap-1.5">
              <Mail size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
              <a
                href={`mailto:${email}`}
                className="truncate text-slate-700! hover:underline"
                title={email}
                onClick={(e) => e.stopPropagation()}
              >
                {email}
              </a>
            </div>
          )}
          {!phone && !email && <span className="text-slate-500">No contact info</span>}
          <div className="flex min-w-0 items-start gap-1.5">
            <MapPin size={11} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="line-clamp-2 min-w-0 flex-1 wrap-anywhere" title={address}>
              {address || 'No address'}
            </span>
            {mapLink && <MapAnchor href={mapLink} name={r.name} />}
          </div>
        </div>

        {children}
      </div>

      {/* Footer: last change and actions; clicks here must not open the record. */}
      <div
        role="presentation"
        className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-[10px] text-slate-500">
          {changed ? 'Updated' : 'Added'} {timeAgo(lastChangeOf(r))}
        </span>
        <div className="flex items-center gap-1">
          {viewAction && (
            <button
              type="button"
              className={`${ICON_BUTTON} hover:bg-slate-100 hover:text-slate-900`}
              onClick={viewAction}
              title={`View ${noun} Details`}
              aria-label={`View details for ${r.name}`}
            >
              <Eye size={12} aria-hidden="true" />
            </button>
          )}
          {h.isUpdateAllowed && h.onEdit && (
            <button
              type="button"
              className={`${ICON_BUTTON} hover:bg-blue-50 hover:text-blue-600`}
              onClick={h.onEdit}
              title={`Edit ${noun}`}
              aria-label={`Edit ${r.name}`}
            >
              <Pencil size={12} aria-hidden="true" />
            </button>
          )}
          {h.isDeleteAllowed && h.onDelete && (
            <button
              type="button"
              className={`${ICON_BUTTON} hover:bg-rose-50 hover:text-rose-600`}
              onClick={h.onDelete}
              title={`Delete ${noun}`}
              aria-label={`Delete ${r.name}`}
            >
              <Trash2 size={12} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface CardDetail {
  label: string;
  value: string;
  sub?: string | undefined;
}
