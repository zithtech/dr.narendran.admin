import { Building2, Layers, MapPinCheck, MapPinOff, Stethoscope, Trophy } from 'lucide-react';

import type { StatItem } from '../../../components/ui/StatStrip';
import type { DoctorSummaryWithLocations } from '../types/locations';

export const isActiveStatus = (status: string | null | undefined): boolean =>
  !status || status.toUpperCase() === 'ACTIVE';

export const locationCount = (d: DoctorSummaryWithLocations): number =>
  Number(d.locations_count ?? 0);

/** "Dr. Name", without doubling the title when the record already has it. */
export const doctorTitle = (name: string): string =>
  name.startsWith('Dr.') ? name : `Dr. ${name}`;

/** The six figures above the doctors list. They cover every doctor, whatever is filtered. */
export function locationStats(doctors: DoctorSummaryWithLocations[]): StatItem[] {
  const total = doctors.length;
  const locations = doctors.reduce((sum, d) => sum + locationCount(d), 0);
  const withLocation = doctors.filter((d) => locationCount(d) > 0).length;
  const several = doctors.filter((d) => locationCount(d) > 1).length;
  const most = doctors.reduce<DoctorSummaryWithLocations | null>(
    (top, d) => (locationCount(d) > (top ? locationCount(top) : 0) ? d : top),
    null,
  );
  const share = (n: number) => `${total ? Math.round((n / total) * 100) : 0}% of doctors`;

  return [
    {
      id: 'doctors',
      label: 'Total doctors',
      value: total,
      note: `${doctors.filter((d) => isActiveStatus(d.status)).length} active`,
      icon: Stethoscope,
    },
    {
      id: 'locations',
      label: 'Practice locations',
      value: locations,
      note: `${total ? (locations / total).toFixed(1) : '0'} per doctor`,
      icon: Building2,
    },
    {
      id: 'with',
      label: 'With a location',
      value: withLocation,
      note: share(withLocation),
      icon: MapPinCheck,
    },
    {
      id: 'several',
      label: 'Several locations',
      value: several,
      note: 'Doctors with 2 or more',
      icon: Layers,
    },
    {
      id: 'most',
      label: 'Most locations',
      value: most ? locationCount(most) : 0,
      note: most ? doctorTitle(most.name) : 'No locations yet',
      icon: Trophy,
    },
    {
      id: 'without',
      label: 'No location yet',
      value: total - withLocation,
      note: share(total - withLocation),
      icon: MapPinOff,
      tone: 'attention',
    },
  ];
}
