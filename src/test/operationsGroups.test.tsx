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

const operations = NAVIGATION_CATEGORIES.find((c) => c.key === 'operations')!;
const pharmacy = operations.modules.find((m) => m.name === 'Pharmacy')!;

const operationsFor = (slugs: string[]) =>
  filterNavigationByPermissions(NAVIGATION_CATEGORIES, slugs, false).find(
    (c) => c.key === 'operations',
  );

describe('Operations menu groups', () => {
  it('Operations has the Pharmacy group and Prescription; Orders stays hidden', () => {
    expect(operations.modules.filter((m) => !m.hiddenFromMenu).map((m) => m.name)).toEqual([
      'Pharmacy',
      'Prescription',
    ]);
    expect(pharmacy.group).toBe(true);
    expect(pharmacy.children?.map((c) => [c.name, c.path])).toEqual([
      ['Medicine Catalog', '/pharmacy'],
      ['Medicine Inventory', '/inventory'],
      ['Reduce Medicine', '/reduce-medicine'],
      ['Medicine Package', '/medicine-packages'],
    ]);
    expect(operations.modules.find((m) => m.name === 'Orders')?.hiddenFromMenu).toBe(true);
  });

  it('every page and its aliases open the Pharmacy group', () => {
    for (const path of [
      '/pharmacy',
      '/inventory',
      '/inventory/reduce',
      '/reduce-stock',
      '/reduce-medicine',
      '/medicine-package',
      '/packages',
      '/medicine-packages/p-1',
    ]) {
      expect(findActiveNavigation(path, NAVIGATION_CATEGORIES).activeModule?.name, path).toBe(
        'Pharmacy',
      );
    }
    expect(findActiveNavigation('/prescriptions', NAVIGATION_CATEGORIES).activeModule?.name).toBe(
      'Prescription',
    );
  });

  it('marks Reduce Medicine, not Medicine Inventory, on /inventory/reduce', () => {
    const { activeModule } = findActiveNavigation('/inventory/reduce', NAVIGATION_CATEGORIES);
    render(
      <MemoryRouter initialEntries={['/inventory/reduce']}>
        <SidebarNavList
          modules={operations.modules}
          activeModule={activeModule}
          onSelectModule={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: 'Pharmacy' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Reduce Medicine' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Medicine Inventory' })).not.toHaveClass('is-active');
  });

  it('shows each user only the pages they may see, opening the first of them', () => {
    const cat = operationsFor(['INVENTORY', 'PRESCRIPTIONS']);
    expect(cat?.modules.map((m) => [m.name, m.path])).toEqual([
      ['Pharmacy', '/inventory'],
      ['Prescription', '/prescriptions'],
    ]);
    expect(cat?.modules.find((m) => m.name === 'Pharmacy')?.children?.map((c) => c.name)).toEqual([
      'Medicine Inventory',
      'Reduce Medicine',
    ]);
    expect(operationsFor(['PRESCRIPTIONS'])?.modules.map((m) => m.name)).toEqual(['Prescription']);
  });

  it('the role editor keeps each page’s own permission and name', () => {
    const names = INITIAL_MODULES.map((m) => [m.slug, m.name]);
    expect(names).toContainEqual(['PHARMACY', 'Pharmacy']);
    expect(names).toContainEqual(['INVENTORY', 'Medicine Inventory']);
    expect(names).toContainEqual(['MEDICINE_PACKAGES', 'Medicine Package']);
    expect(INITIAL_MODULES.map((m) => m.name)).not.toContain('Medicine Catalog');
  });
});
