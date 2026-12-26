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

const category = (key: string) => NAVIGATION_CATEGORIES.find((c) => c.key === key)!;
const network = category('network');
const group = (name: string) => network.modules.find((m) => m.name === name)!;

const networkFor = (slugs: string[]) =>
  filterNavigationByPermissions(NAVIGATION_CATEGORIES, slugs, false).find(
    (c) => c.key === 'network',
  );

describe('Network menu groups', () => {
  it('Network has Facilities, Partners and Referrals & Alliances', () => {
    expect(network.modules.map((m) => m.name)).toEqual([
      'Facilities',
      'Partners',
      'Referrals & Alliances',
    ]);
    expect(group('Facilities').children?.map((c) => c.name)).toEqual([
      'Hospitals',
      'Branches',
      'Location Management',
    ]);
    expect(group('Partners').children?.map((c) => c.name)).toEqual([
      'Linked Labs',
      'Lab Services',
      'Linked Medicals',
    ]);
    expect(group('Referrals & Alliances').children?.map((c) => c.name)).toEqual([
      'Referrals',
      'Alliance Doctors',
    ]);
  });

  it('Location Management left Clinical and Lab Services left Operations', () => {
    const names = (key: string) => category(key).modules.map((m) => m.name);
    expect(names('clinical')).not.toContain('Location Management');
    expect(names('operations')).not.toContain('Lab Services');
  });

  it('every page, its aliases and the pages under it open the right group in Network', () => {
    const cases: [string, string][] = [
      ['/hospitals', 'Facilities'],
      ['/branches/b-1', 'Facilities'],
      ['/locations', 'Facilities'],
      ['/labs', 'Partners'],
      ['/lab-services', 'Partners'],
      ['/linked-medicals', 'Partners'],
      ['/referral', 'Referrals & Alliances'],
      ['/alliance-doctors', 'Referrals & Alliances'],
      ['/alliances/doctors', 'Referrals & Alliances'],
    ];
    for (const [path, name] of cases) {
      const { activeCategory, activeModule } = findActiveNavigation(path, NAVIGATION_CATEGORIES);
      expect(activeModule?.name, path).toBe(name);
      expect(activeCategory?.key, path).toBe('network');
    }
  });

  it('marks the group and the current page in the sidebar', () => {
    const { activeModule } = findActiveNavigation('/lab-services', NAVIGATION_CATEGORIES);
    render(
      <MemoryRouter initialEntries={['/lab-services']}>
        <SidebarNavList
          modules={network.modules}
          activeModule={activeModule}
          onSelectModule={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: 'Partners' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Lab Services' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Linked Labs' })).not.toHaveClass('is-active');
  });

  it('shows each user only the pages they may see, opening the first of them', () => {
    const cat = networkFor(['LOCATIONS', 'LAB_SERVICES']);
    expect(cat?.modules.map((m) => [m.name, m.path])).toEqual([
      ['Facilities', '/locations'],
      ['Partners', '/lab-services'],
    ]);
    expect(networkFor(['DOCTORS'])).toBeUndefined();
  });

  it('the role editor keeps each page’s own permission and name, not the group', () => {
    const names = INITIAL_MODULES.map((m) => [m.slug, m.name]);
    expect(names).toContainEqual(['LOCATIONS', 'Location Management']);
    expect(names).toContainEqual(['LAB_SERVICES', 'Lab Services']);
    expect(names).toContainEqual(['ALLIANCE_DOCTORS', 'Alliances – Doctor Management']);
    for (const g of ['Facilities', 'Partners', 'Referrals & Alliances']) {
      expect(INITIAL_MODULES.map((m) => m.name)).not.toContain(g);
    }
  });
});
