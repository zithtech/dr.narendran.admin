import { ProfileSection } from '../../../components/ui/ProfileDrawer';
import { useResource } from '../../../hooks/useResource';
import { isActiveStatus } from '../lib/locationStats';
import type { DoctorLocation } from '../types/locations';
import { PrimaryTag } from './LocationListParts';

/** The practice locations of one doctor, for the view drawer. */
export function DoctorLocationsSection({ doctorId }: { doctorId: string }) {
  const { items, loading, error, refresh } = useResource<DoctorLocation>(
    `doctors/${doctorId}/locations/all`,
    'locations',
  );
  const note = loading ? 'Loading locations…' : error || 'No practice location added yet.';

  return (
    <ProfileSection
      title={items.length > 0 ? `Practice locations (${items.length})` : 'Practice locations'}
      rows={items.map((l) => ({
        label: isActiveStatus(l.status) ? 'Location' : 'Inactive location',
        mark: l.location_name.trim().slice(0, 2),
        value: (
          <span className="inline-flex flex-wrap items-center gap-2">
            {l.location_name}
            {l.is_primary && <PrimaryTag />}
          </span>
        ),
        sub: l.address?.trim() || 'No street address',
        action: l.map_link
          ? {
              label: 'Map',
              name: `View ${l.location_name} on the map`,
              href: l.map_link,
              external: true,
            }
          : undefined,
      }))}
    >
      {items.length === 0 && (
        <p className="m-0 text-[13px] text-slate-500" role={error ? 'alert' : undefined}>
          {note}{' '}
          {error && !loading && (
            <button type="button" className="profile-row-action" onClick={() => void refresh()}>
              Retry
            </button>
          )}
        </p>
      )}
    </ProfileSection>
  );
}
