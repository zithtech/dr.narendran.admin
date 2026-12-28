import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import {
  filterNavigationByPermissions,
  findActiveNavigation,
  NAVIGATION_CATEGORIES,
} from '../components/navigation/navigationConfig';
import { SidebarNavList } from '../components/navigation/SidebarNavList';
import { INITIAL_MODULES } from '../components/RoleModal';

const clinical = NAVIGATION_CATEGORIES.find((c) => c.key === 'clinical')!;
const admission = clinical.modules.find((m) => m.name === 'Admission')!;
const PAGES = ['Ward Management', 'Room Management', 'Bed Management', 'Bed Booking'];

function renderMenu(path: string, modules = clinical.modules) {
  const { activeModule } = findActiveNavigation(path, NAVIGATION_CATEGORIES);
  const onSelectModule = vi.fn();
  render(
    <MemoryRouter initialEntries={[path]}>
      <SidebarNavList
        modules={modules}
        activeModule={activeModule}
        onSelectModule={onSelectModule}
      />
    </MemoryRouter>,
  );
  return { onSelectModule };
}

const clinicalFor = (slugs: string[]) =>
  filterNavigationByPermissions(NAVIGATION_CATEGORIES, slugs, false).find(
    (c) => c.key === 'clinical',
  );

describe('Admission menu: Ward, Room, Bed and Bed Booking under one parent', () => {
  it('groups the four pages under Admission, like Patients', () => {
    expect(admission.children?.map((c) => [c.name, c.path])).toEqual([
      ['Ward Management', '/wards'],
      ['Room Management', '/rooms'],
      ['Bed Management', '/beds'],
      ['Bed Booking', '/bed-bookings'],
    ]);
    // They are no longer separate top-level items.
    const topLevel = clinical.modules.map((m) => m.name);
    for (const page of PAGES) expect(topLevel).not.toContain(page);
  });

  it('shows them as an expandable submenu, marking the current page and Admission', () => {
    renderMenu('/beds');
    expect(screen.getByRole('button', { name: 'Admission' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Bed Management' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Ward Management' })).not.toHaveClass('is-active');

    const toggle = screen.getByRole('button', { name: 'Admission submenu' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Bed Booking' })).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Bed Booking' })).toBeInTheDocument();
  });

  it('each page, and the pages under it, belong to Admission', () => {
    for (const path of ['/wards', '/rooms', '/beds', '/bed-bookings', '/rooms/room-1']) {
      expect(findActiveNavigation(path, NAVIGATION_CATEGORIES).activeModule?.name).toBe(
        'Admission',
      );
    }
  });

  it('shows only the pages the user may see, and opens the first of them', () => {
    const onlyBeds = clinicalFor(['BEDS', 'BED_BOOKINGS']);
    const group = onlyBeds?.modules.find((m) => m.name === 'Admission');
    expect(group?.children?.map((c) => c.name)).toEqual(['Bed Management', 'Bed Booking']);
    expect(group?.path).toBe('/beds');

    expect(clinicalFor(['ROOMS'])?.modules.find((m) => m.name === 'Admission')?.path).toBe(
      '/wards',
    );
    // None of the four: no Admission menu.
    expect(clinicalFor(['PATIENTS'])?.modules.find((m) => m.name === 'Admission')).toBeUndefined();
  });

  it('with a permission check, a user with any one of the pages sees Admission', () => {
    const categories = filterNavigationByPermissions(
      NAVIGATION_CATEGORIES,
      [],
      false,
      [],
      (slug) => slug === 'BED_BOOKINGS',
    );
    const group = categories
      .find((c) => c.key === 'clinical')
      ?.modules.find((m) => m.name === 'Admission');
    expect(group?.children?.map((c) => c.name)).toEqual(['Bed Booking']);
    expect(group?.path).toBe('/bed-bookings');
  });

  it('the role editor still lists each page’s own permission, not Admission', () => {
    const names = INITIAL_MODULES.map((m) => [m.slug, m.name]);
    expect(names).toContainEqual(['ROOMS', 'Ward Management']);
    expect(names).toContainEqual(['BEDS', 'Bed Management']);
    expect(names).toContainEqual(['BED_BOOKINGS', 'Bed Booking']);
    expect(INITIAL_MODULES.map((m) => m.name)).not.toContain('Admission');
  });
});
