import { Building2, ExternalLink, Eye, Mail, MapPin, Pencil, Phone, Star, Trash2 } from 'lucide-react';

import { DoctorQualificationTable } from '../../../components/DoctorQualificationBadge';
import { CopyableCode } from '../../../components/ui/CopyableCode';
import { Badge, StatusDot } from '../../../components/ui/primitives';
import { ProfilePhoto } from '../../../components/ui/ProfilePhoto';
import { initials } from '../../../lib/format';
import { doctorTitle, isActiveStatus, locationCount } from '../lib/locationStats';
import type { DoctorLocation, DoctorSummaryWithLocations } from '../types/locations';

/** Cells and cards of the two Location Management lists: the doctors, and one doctor's locations. */

const CARD =
  'flex w-full min-w-0 flex-col justify-between space-y-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs transition-colors hover:border-slate-300';

export const specializationOf = (d: DoctorSummaryWithLocations): string =>
  [d.specialization, d.specialty].map((s) => s?.trim()).find(Boolean) ?? 'General Medicine';

export function LocationCountBadge({ doctor }: { doctor: DoctorSummaryWithLocations }) {
  const count = locationCount(doctor);
  return (
    <Badge tone={count > 0 ? 'green' : 'neutral'}>
      <Building2 size={11} className="mr-1 inline" aria-hidden="true" />
      {count} {count === 1 ? 'Location' : 'Locations'}
    </Badge>
  );
}

/** One doctor in the Cards view; the same build as DoctorCard. */
export function DoctorLocationsCard({
  doctor: d,
  actionLabel,
  onView,
  onOpen,
}: {
  doctor: DoctorSummaryWithLocations;
  actionLabel: string;
  /** The details, from a click on the card. */
  onView: () => void;
  /** The page with the doctor's locations, from the button. */
  onOpen: () => void;
}) {
  const name = doctorTitle(d.name);
  return (
    // The name is the keyboard route; the card is a bigger click target.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      data-testid={`doctor-locations-card-${d.id}`}
      className={`${CARD} cursor-pointer`}
      onClick={onView}
    >
      <div className="min-w-0 space-y-3">
        <div className="flex min-w-0 items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full border border-slate-200 bg-linear-to-br from-emerald-500 to-teal-600 text-xs font-bold text-white">
              <ProfilePhoto
                src={d.profile_image_url}
                alt={name}
                className="h-full w-full object-cover"
                fallback={initials(d.name)}
              />
            </div>
            <div className="min-w-0">
              <h4 className="m-0 min-w-0" title={name}>
                <button
                  type="button"
                  className="block max-w-full cursor-pointer truncate text-left text-xs font-bold text-slate-900 hover:text-teal-700 sm:text-sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    onView();
                  }}
                >
                  {name}
                </button>
              </h4>
              {d.doctor_code && (
                <div className="mt-0.5">
                  <CopyableCode
                    code={d.doctor_code}
                    label="doctor code"
                    codeClassName="text-[10.5px] font-mono font-bold text-[#1447e6] bg-[#eff6ff] px-2 py-0.5 rounded border border-[#bedbff]/80"
                  />
                </div>
              )}
            </div>
          </div>
          <StatusDot active={isActiveStatus(d.status)} />
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2 text-[11px]">
          <div className="min-w-0">
            <span className="block text-[10px] text-slate-500">Specialization</span>
            <span className="block truncate font-medium text-slate-800" title={specializationOf(d)}>
              {specializationOf(d)}
            </span>
            <span className="block text-[10px] text-slate-500">
              {d.qualification?.trim() ? (
                <DoctorQualificationTable qualification={d.qualification} maxVisible={2} />
              ) : (
                'No qualification'
              )}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] text-slate-500">Hospital & branch</span>
            <span className="block truncate font-medium text-slate-800" title={d.hospital_name}>
              {d.hospital_name ?? 'Unknown'}
            </span>
            <span className="block truncate text-[10px] text-slate-500" title={d.branch_name}>
              {d.branch_name ?? 'No specific branch'}
            </span>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-1 text-[11px] text-slate-600">
          {d.phone && (
            <div className="flex items-center gap-1.5">
              <Phone size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
              <span>{d.phone}</span>
            </div>
          )}
          {d.email && (
            <div className="flex min-w-0 items-center gap-1.5">
              <Mail size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
              <span className="truncate">{d.email}</span>
            </div>
          )}
          {!d.phone && !d.email && <span className="text-slate-500">No contact info</span>}
        </div>
      </div>

      <div className="flex min-w-0 items-center justify-between gap-2 border-t border-slate-100 pt-2">
        <LocationCountBadge doctor={d} />
        <div className="flex items-center gap-1">
          {onView && (
            <button
              type="button"
              className="ui-tap inline-flex cursor-pointer items-center justify-center rounded-md border border-slate-200 p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              onClick={(e) => {
                e.stopPropagation();
                onView();
              }}
              title="View doctor details"
              aria-label={`View ${name}`}
            >
              <Eye size={13} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-teal-200/60 bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-700 transition-colors hover:bg-teal-100"
            onClick={(e) => {
              e.stopPropagation();
              onOpen();
            }}
            aria-label={`${actionLabel} of ${name}`}
          >
            <MapPin size={12} aria-hidden="true" />
            <span>{actionLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── One doctor's locations ───────────────────────── */

export function PrimaryTag() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-200/80 bg-amber-50 px-1.5 py-0.5 text-[10.5px] leading-none font-bold whitespace-nowrap text-amber-800">
      <Star size={10} className="fill-amber-500 text-amber-500" aria-hidden="true" />
      Primary
    </span>
  );
}

export function MapLink({ location }: { location: DoctorLocation }) {
  return location.map_link ? (
    <a
      href={location.map_link}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap text-blue-600 hover:text-blue-700"
      aria-label={`View ${location.location_name} on the map`}
    >
      <span>View on Map</span>
      <ExternalLink size={12} aria-hidden="true" />
    </a>
  ) : (
    <span className="ui-muted">No map link</span>
  );
}

export interface LocationActions {
  /** Left out when the user may not do it, or when it does not apply. */
  onMakePrimary?: (() => void) | undefined;
  onEdit?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  isSavingPrimary: boolean;
}

export function MakePrimaryButton({
  location,
  onMakePrimary,
  isSavingPrimary,
}: Pick<LocationActions, 'onMakePrimary' | 'isSavingPrimary'> & { location: DoctorLocation }) {
  if (!onMakePrimary) return null;
  return (
    <button
      type="button"
      className="ui-tap inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 text-[11px] font-semibold whitespace-nowrap text-amber-800 transition-colors hover:bg-amber-100/80 disabled:cursor-wait disabled:opacity-60"
      onClick={onMakePrimary}
      disabled={isSavingPrimary}
      title="Set as primary practice location"
      aria-label={`Make ${location.location_name} the primary location`}
    >
      <Star size={11} aria-hidden="true" />
      <span>Make Primary</span>
    </button>
  );
}

export function EditDeleteButtons({
  location: l,
  onEdit,
  onDelete,
}: Pick<LocationActions, 'onEdit' | 'onDelete'> & { location: DoctorLocation }) {
  const button =
    'ui-tap inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-slate-500 transition-colors disabled:cursor-not-allowed disabled:opacity-40';
  return (
    <div className="flex items-center gap-0.5">
      {onEdit && (
        <button
          type="button"
          className={`${button} hover:bg-blue-50 hover:text-blue-600`}
          onClick={onEdit}
          title="Edit practice location"
          aria-label={`Edit ${l.location_name}`}
        >
          <Pencil size={14} aria-hidden="true" />
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          className={`${button} enabled:hover:bg-rose-50 enabled:hover:text-rose-600`}
          onClick={onDelete}
          disabled={l.is_primary}
          title={
            l.is_primary
              ? 'Cannot delete the primary location. Make another location primary first.'
              : 'Delete practice location'
          }
          aria-label={`Delete ${l.location_name}`}
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** One practice location in the Cards view. */
export function LocationCard({
  location: l,
  onView,
  ...actions
}: LocationActions & {
  location: DoctorLocation;
  onView?: (() => void) | undefined;
}) {
  return (
    <div data-testid={`location-card-${l.id}`} className={CARD}>
      <div className="min-w-0 space-y-3">
        <div className="flex min-w-0 items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-linear-to-br from-emerald-500 to-teal-600 text-white">
              <MapPin size={17} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h4
                className="truncate text-xs font-bold text-slate-900 sm:text-sm"
                title={l.location_name}
              >
                {l.location_name}
              </h4>
              {l.is_primary && (
                <div className="mt-0.5">
                  <PrimaryTag />
                </div>
              )}
            </div>
          </div>
          <StatusDot active={isActiveStatus(l.status)} />
        </div>
        <p className="m-0 line-clamp-2 text-[11px] text-slate-600" title={l.address ?? undefined}>
          {[l.address].find(Boolean) ?? 'No street address'}
        </p>
        <div className="text-[11px]">
          <MapLink location={l} />
        </div>
      </div>
      <div className="flex min-w-0 items-center justify-between gap-2 border-t border-slate-100 pt-2">
        <div>
          <MakePrimaryButton location={l} {...actions} />
        </div>
        <div className="flex items-center gap-0.5">
          {onView && (
            <button
              type="button"
              className="ui-tap inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              onClick={onView}
              title="View practice location details"
              aria-label={`View ${l.location_name}`}
            >
              <Eye size={14} aria-hidden="true" />
            </button>
          )}
          <EditDeleteButtons location={l} {...actions} />
        </div>
      </div>
    </div>
  );
}
