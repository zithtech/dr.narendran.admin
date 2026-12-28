import { Building2, Layers, MapPinCheck, MapPinOff, Stethoscope, Trophy } from 'lucide-react';

import type { StatItem } from '../../../components/ui/StatStrip';
import type { ListFigures } from '../../../hooks/useServerResource';
import { readFigures } from '../../../pages/networkStats';
import type { DoctorSummaryWithLocations } from '../types/locations';

export const isActiveStatus = (status: string | null | undefined): boolean =>
  !status || status.toUpperCase() === 'ACTIVE';

export const locationCount = (d: DoctorSummaryWithLocations): number =>
  Number(d.locations_count ?? 0);

/** "Dr. Name", without doubling the title when the record already has it. */
export const doctorTitle = (name: string): string =>
  name.startsWith('Dr.') ? name : `Dr. ${name}`;

/** The six figures above the doctors list. They cover every doctor, whatever is filtered. */
export function locationStats(list: ListFigures): StatItem[] {
  const { total, stat, text } = readFigures(list);
  const locations = stat('locations');
  const withLocation = stat('withLocation');
  const most = text('most');
  const share = (n: number) => `${total ? Math.round((n / total) * 100) : 0}% of doctors`;

  return [
    {
      id: 'doctors',
      label: 'Total doctors',
      value: total,
      note: `${stat('active')} active`,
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
      value: stat('several'),
      note: 'Doctors with 2 or more',
      icon: Layers,
    },
    {
      id: 'most',
      label: 'Most locations',
      value: stat('most'),
      note: most ? doctorTitle(most) : 'No locations yet',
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
