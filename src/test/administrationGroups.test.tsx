import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import {
  filterNavigationByPermissions,
  findActiveNavigation,
  NAVIGATION_CATEGORIES,
} from '../components/navigation/navigationConfig';
import { SidebarNavList } from '../components/navigation/SidebarNavList';
import { INITIAL_MODULES } from '../components/RoleModal';

const admin = NAVIGATION_CATEGORIES.find((c) => c.key === 'administration')!;
const group = (name: string) => admin.modules.find((m) => m.name === name)!;

const adminFor = (slugs: string[]) =>
  filterNavigationByPermissions(NAVIGATION_CATEGORIES, slugs, false).find(
    (c) => c.key === 'administration',
  );

describe('Administration menu groups', () => {
  it('Administration has Users & Access, Workforce and Settings', () => {
    expect(admin.modules.map((m) => m.name)).toEqual(['Users & Access', 'Workforce', 'Settings']);
    expect(group('Users & Access').children?.map((c) => [c.name, c.path])).toEqual([
      ['User Accounts', '/users'],
      ['Roles & Permissions', '/roles'],
      ['Client Portals', '/client-portals'],
    ]);
    expect(group('Workforce').children?.map((c) => [c.name, c.path])).toEqual([
      ['Staff Management', '/staff'],
      ['Attendance & Shifts', '/attendance'],
      ['Shift Management', '/shifts'],
    ]);
    expect(group('Settings').group).toBeUndefined();
  });

  it('every page, and the pages under it, open the right group', () => {
    const cases: [string, string][] = [
      ['/users', 'Users & Access'],
      ['/roles', 'Users & Access'],
      ['/client-portals/p-1', 'Users & Access'],
      ['/staff', 'Workforce'],
      ['/staff/s-1', 'Workforce'],
      ['/attendance', 'Workforce'],
      ['/shifts', 'Workforce'],
      ['/settings', 'Settings'],
    ];
    for (const [path, name] of cases) {
      const { activeCategory, activeModule } = findActiveNavigation(path, NAVIGATION_CATEGORIES);
      expect(activeModule?.name, path).toBe(name);
      expect(activeCategory?.key, path).toBe('administration');
    }
  });

  it('marks the group and the current page in the sidebar', () => {
    const { activeModule } = findActiveNavigation('/shifts', NAVIGATION_CATEGORIES);
    render(
      <MemoryRouter initialEntries={['/shifts']}>
        <SidebarNavList
          modules={admin.modules}
          activeModule={activeModule}
          onSelectModule={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: 'Workforce' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Shift Management' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Attendance & Shifts' })).not.toHaveClass(
      'is-active',
    );
    expect(screen.getByRole('button', { name: 'Users & Access' })).not.toHaveClass('is-active');
  });

  it('shows each user only the pages they may see, opening the first of them', () => {
    const cat = adminFor(['CLIENT_PORTALS', 'ATTENDANCE', 'SETTINGS']);
    expect(cat?.modules.map((m) => [m.name, m.path])).toEqual([
      ['Users & Access', '/client-portals'],
      ['Workforce', '/attendance'],
      ['Settings', '/settings'],
    ]);
    expect(adminFor(['SETTINGS'])?.modules.map((m) => m.name)).toEqual(['Settings']);
  });

  it('the role editor keeps each page’s own permission and name, not the group', () => {
    const names = INITIAL_MODULES.map((m) => [m.slug, m.name]);
    for (const pair of [
      ['USERS', 'User Accounts'],
      ['ROLES', 'Roles & Permissions'],
      ['CLIENT_PORTALS', 'Client Portals'],
      ['STAFF', 'Staff Management'],
      ['ATTENDANCE', 'Attendance & Shifts'],
      ['SHIFT_MANAGEMENT', 'Shift Management'],
      ['SETTINGS', 'Settings'],
    ]) {
      expect(names).toContainEqual(pair);
    }
    for (const g of ['Users & Access', 'Workforce']) {
      expect(INITIAL_MODULES.map((m) => m.name)).not.toContain(g);
    }
  });
});
