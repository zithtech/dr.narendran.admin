import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import {
  activeChildOf,
  filterNavigationByPermissions,
  findActiveNavigation,
  NAVIGATION_CATEGORIES,
} from '../components/navigation/navigationConfig';
import { SidebarNavList } from '../components/navigation/SidebarNavList';
import { INITIAL_MODULES } from '../components/RoleModal';

const clinical = NAVIGATION_CATEGORIES.find((c) => c.key === 'clinical')!;
const group = (name: string) => clinical.modules.find((m) => m.name === name)!;

// The sidebar as the app shows it: the active module follows the URL as the user navigates.
function LiveMenu() {
  const { activeModule } = findActiveNavigation(useLocation().pathname, NAVIGATION_CATEGORIES);
  return (
    <SidebarNavList
      modules={clinical.modules}
      activeModule={activeModule}
      onSelectModule={vi.fn()}
    />
  );
}

const expanded = (name: string) =>
  screen.getByRole('button', { name: `${name} submenu` }).getAttribute('aria-expanded') === 'true';

function renderMenu(path: string) {
  const { activeModule } = findActiveNavigation(path, NAVIGATION_CATEGORIES);
  render(
    <MemoryRouter initialEntries={[path]}>
      <SidebarNavList
        modules={clinical.modules}
        activeModule={activeModule}
        onSelectModule={vi.fn()}
      />
    </MemoryRouter>,
  );
}

const clinicalFor = (slugs: string[]) =>
  filterNavigationByPermissions(NAVIGATION_CATEGORIES, slugs, false).find(
    (c) => c.key === 'clinical',
  );

describe('Clinical menu groups', () => {
  it('Clinical has Doctors Hub, Patients, Appointments, Admission (Location Management moved to Network)', () => {
    expect(clinical.modules.filter((m) => !m.hiddenFromMenu).map((m) => m.name)).toEqual([
      'Doctors Hub',
      'Patients',
      'Appointments',
      'Admission',
    ]);
    expect(group('Doctors Hub').children?.map((c) => c.path)).toEqual([
      '/doctors',
      '/availability',
      '/reviews',
    ]);
    expect(group('Patients').children?.map((c) => c.path)).toEqual([
      '/patients',
      '/existing-patients',
      '/patient-timelines',
      '/medical-records',
      '/patients/bed-booking',
    ]);
    expect(group('Appointments').children?.map((c) => c.path)).toEqual([
      '/appointments',
      '/appointments/today',
    ]);
  });

  it('every page, its aliases and the pages under it open the right group', () => {
    const cases: [string, string][] = [
      ['/doctors', 'Doctors Hub'],
      ['/doctor/profile', 'Doctors Hub'],
      ['/doctor-availability', 'Doctors Hub'],
      ['/reviews', 'Doctors Hub'],
      ['/patients/p-1', 'Patients'],
      ['/patients/existing', 'Patients'],
      ['/patient-timelines', 'Patients'],
      ['/medical-records', 'Patients'],
      ['/appointments/today', 'Appointments'],
      ['/appointments/a-1', 'Appointments'],
    ];
    for (const [path, name] of cases) {
      expect(findActiveNavigation(path, NAVIGATION_CATEGORIES).activeModule?.name, path).toBe(name);
    }
    // Doctor Attendance stays its own (hidden) page.
    expect(
      findActiveNavigation('/doctor/attendance', NAVIGATION_CATEGORIES).activeModule?.name,
    ).toBe('Doctor Attendance');
  });

  it("marks only Today's Schedule on /appointments/today, not All Appointments too", () => {
    renderMenu('/appointments/today');
    expect(screen.getByRole('button', { name: 'Appointments' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: "Today's Schedule" })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'All Appointments' })).not.toHaveClass('is-active');

    const children = group('Appointments').children;
    expect(activeChildOf(children, '/appointments/a-1')?.name).toBe('All Appointments');
    expect(activeChildOf(group('Doctors Hub').children, '/profile')?.name).toBe('Doctors');
  });

  it('shows each user only the pages they may see, opening the first of them', () => {
    const cat = clinicalFor(['REVIEWS', 'MEDICAL_RECORDS', 'TODAYS_SCHEDULE']);
    const names = (n: string) => cat?.modules.find((m) => m.name === n);
    expect(names('Doctors Hub')?.children?.map((c) => c.name)).toEqual(['Ratings & Reviews']);
    expect(names('Doctors Hub')?.path).toBe('/reviews');
    expect(names('Patients')?.path).toBe('/medical-records');
    expect(names('Appointments')?.path).toBe('/appointments/today');

    expect(clinicalFor(['ROOMS'])?.modules.map((m) => m.name)).toEqual(['Admission']);
  });

  it('the role editor keeps each page’s own permission and name, not the group', () => {
    const names = INITIAL_MODULES.map((m) => [m.slug, m.name]);
    expect(names).toContainEqual(['DOCTORS', 'Doctors']);
    expect(names).toContainEqual(['AVAILABILITY', 'Availability & Slots']);
    expect(names).toContainEqual(['REVIEWS', 'Ratings & Reviews']);
    expect(names).toContainEqual(['PATIENTS', 'Patients']);
    expect(names).toContainEqual(['PATIENT_TIMELINES', 'Patient Timelines']);
    expect(names).toContainEqual(['MEDICAL_RECORDS', 'Medical Records']);
    expect(names).toContainEqual(['APPOINTMENTS', 'Appointments']);
    expect(names).toContainEqual(['TODAYS_SCHEDULE', "Today's Schedule"]);
    expect(INITIAL_MODULES.map((m) => m.name)).not.toContain('Doctors Hub');
  });

  it('opening Clinical (Doctors) expands only Doctors Hub; the other groups start folded', () => {
    render(
      <MemoryRouter initialEntries={['/doctors']}>
        <LiveMenu />
      </MemoryRouter>,
    );
    expect(expanded('Doctors Hub')).toBe(true);
    for (const name of ['Patients', 'Appointments', 'Admission'])
      expect(expanded(name)).toBe(false);
    expect(screen.getByRole('button', { name: 'Availability & Slots' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'All Patients' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ward Management' })).not.toBeInTheDocument();
  });

  it('keeps the user’s own choices, and opens the group of the page they move to', () => {
    render(
      <MemoryRouter initialEntries={['/doctors']}>
        <LiveMenu />
      </MemoryRouter>,
    );
    // Open Patients by hand: both stay open.
    fireEvent.click(screen.getByRole('button', { name: 'Patients submenu' }));
    expect(expanded('Patients')).toBe(true);
    expect(expanded('Doctors Hub')).toBe(true);

    // Moving to a page in Patients: only Patients is open now.
    fireEvent.click(screen.getByRole('button', { name: 'Medical Records' }));
    expect(expanded('Patients')).toBe(true);
    expect(expanded('Doctors Hub')).toBe(false);
    expect(screen.getByRole('button', { name: 'Medical Records' })).toHaveClass('is-active');

    // Folding the current group by hand stays folded on the same group.
    fireEvent.click(screen.getByRole('button', { name: 'Patients submenu' }));
    expect(expanded('Patients')).toBe(false);
  });
});
