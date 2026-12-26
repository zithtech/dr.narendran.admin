import { describe, expect, it } from 'vitest';

import {
  buildPatientNavCategories,
  filterNavigationByPermissions,
  findActiveNavigation,
  type NavCategory,
  PATIENT_OWN_DATA_SLUGS,
} from '../components/navigation/navigationConfig';

const menu = (categories: NavCategory[], key: string) =>
  categories
    .find((c) => c.key === key)
    ?.modules.filter((m) => !m.hiddenFromMenu)
    .map((m) => (m.children ? [m.name, m.children.map((c) => c.name)] : m.name));

/** The patient menu for a role with these module permissions, as the portal builds it. */
const patientMenu = (slugs: string[], showAvailabilityPage = false) =>
  filterNavigationByPermissions(
    buildPatientNavCategories({ showAvailabilityPage }),
    [],
    false,
    [],
    (slug) => PATIENT_OWN_DATA_SLUGS.has(slug) || slugs.includes(slug),
  );

const DEFAULT_PAGES = [
  'DASHBOARD',
  'DOCTORS',
  'APPOINTMENTS',
  'MEDICAL_RECORDS',
  'PRESCRIPTIONS',
  'PATIENT_SUPPORT',
  'CHAT',
];

describe('patient menu groups', () => {
  it('a patient with the default pages sees them grouped', () => {
    const own = patientMenu(DEFAULT_PAGES);
    expect(menu(own, 'dashboard')).toEqual(['Patient Dashboard']);
    expect(menu(own, 'clinical')).toEqual([
      ['Doctors & Appointments', ['Doctors & Booking', 'My Appointments']],
      ['My Health', ['Medical Records', 'My Admission']],
      'My Reviews',
    ]);
    expect(menu(own, 'operations')).toEqual(['My Prescriptions']);
    // Staff Chat stays its own item when the role has Chat, as before.
    expect(menu(own, 'support')).toEqual([
      ['Help & Messages', ['Patient Support', 'Patient Chat']],
      'Chat',
    ]);
  });

  it('opening a tab lands on the first page of its first group', () => {
    const own = patientMenu(DEFAULT_PAGES);
    const pathOf = (key: string) => own.find((c) => c.key === key)?.modules[0]?.path;
    expect(pathOf('clinical')).toBe('/patient/doctors');
    expect(pathOf('support')).toBe('/patient/support');
  });

  it('staff pages the role grants join the matching patient group', () => {
    const more = patientMenu(
      [
        ...DEFAULT_PAGES,
        'AVAILABILITY',
        'REVIEWS',
        'PATIENT_TIMELINES',
        'BED_BOOKINGS',
        'DOCTOR_SUPPORT',
      ],
      true,
    );
    expect(menu(more, 'clinical')).toEqual([
      [
        'Doctors & Appointments',
        ['Doctors & Booking', 'My Appointments', 'Availability & Slots', 'Ratings & Reviews'],
      ],
      ['My Health', ['Medical Records', 'My Admission', 'Patient Timelines', 'Bed Booking']],
      'My Reviews',
    ]);
    // Bed Booking once, as the Admission page and not its shortcut under Patients.
    const health = more
      .find((c) => c.key === 'clinical')
      ?.modules.find((m) => m.name === 'My Health');
    expect(health?.children?.at(-1)?.path).toBe('/bed-bookings');
    expect(menu(more, 'support')).toEqual([
      ['Help & Messages', ['Patient Support', 'Patient Chat', 'Doctor Support']],
      'Chat',
    ]);
    // Other staff groups keep their own name and place.
    expect(menu(patientMenu([...DEFAULT_PAGES, 'INVENTORY']), 'operations')).toEqual([
      'My Prescriptions',
      ['Pharmacy', ['Medicine Inventory', 'Reduce Medicine']],
    ]);
  });

  it('never gives a patient the staff pages their own pages replace', () => {
    const all = filterNavigationByPermissions(
      buildPatientNavCategories({ showAvailabilityPage: true }),
      [],
      false,
      [],
      () => true,
    );
    const paths = all.flatMap((c) =>
      c.modules.flatMap((m) => (m.children ? m.children.map((ch) => ch.path) : [m.path])),
    );
    for (const staffPage of [
      '/doctors',
      '/appointments',
      '/medical-records',
      '/prescriptions',
      '/support',
    ]) {
      expect(paths).not.toContain(staffPage);
    }
  });

  it('a group shows the pages the patient may see, even only one', () => {
    expect(menu(patientMenu(['DOCTORS']), 'clinical')).toEqual([
      ['Doctors & Appointments', ['Doctors & Booking']],
      ['My Health', ['My Admission']],
      'My Reviews',
    ]);
  });

  it('patient pages open their group', () => {
    const all = buildPatientNavCategories({ showAvailabilityPage: true });
    const cases: [string, string][] = [
      ['/patient/doctors', 'Doctors & Appointments'],
      ['/patient/appointments', 'Doctors & Appointments'],
      ['/patient/medical-records', 'My Health'],
      ['/patient/admission', 'My Health'],
      ['/patient/support', 'Help & Messages'],
      ['/patient/chat', 'Help & Messages'],
      ['/patient/prescriptions/rx-1', 'My Prescriptions'],
    ];
    for (const [path, name] of cases) {
      expect(findActiveNavigation(path, all).activeModule?.name, path).toBe(name);
    }
  });
});
