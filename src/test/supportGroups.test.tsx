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

const support = NAVIGATION_CATEGORIES.find((c) => c.key === 'support')!;
const helpDesk = support.modules.find((m) => m.name === 'Help Desk')!;

const supportFor = (slugs: string[]) =>
  filterNavigationByPermissions(NAVIGATION_CATEGORIES, slugs, false).find(
    (c) => c.key === 'support',
  );

describe('Support menu groups', () => {
  it('Support has the Help Desk group and Chat on its own', () => {
    expect(support.modules.map((m) => m.name)).toEqual(['Help Desk', 'Chat']);
    expect(helpDesk.children?.map((c) => [c.name, c.path])).toEqual([
      ['Patient Support', '/support'],
      ['Doctor Support', '/doctor-support'],
    ]);
    expect(support.modules.find((m) => m.name === 'Chat')?.group).toBeUndefined();
  });

  it('Chat, under /support/chat, stays Chat and not Patient Support', () => {
    expect(findActiveNavigation('/support', NAVIGATION_CATEGORIES).activeModule?.name).toBe(
      'Help Desk',
    );
    expect(findActiveNavigation('/doctor-support', NAVIGATION_CATEGORIES).activeModule?.name).toBe(
      'Help Desk',
    );
    for (const path of ['/support/chat', '/chat']) {
      expect(findActiveNavigation(path, NAVIGATION_CATEGORIES).activeModule?.name, path).toBe(
        'Chat',
      );
    }
  });

  it('marks Help Desk and Doctor Support in the sidebar on /doctor-support', () => {
    const { activeModule } = findActiveNavigation('/doctor-support', NAVIGATION_CATEGORIES);
    render(
      <MemoryRouter initialEntries={['/doctor-support']}>
        <SidebarNavList
          modules={support.modules}
          activeModule={activeModule}
          onSelectModule={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: 'Help Desk' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Doctor Support' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Patient Support' })).not.toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Chat' })).not.toHaveClass('is-active');
  });

  it('shows each user only the pages they may see, opening the first of them', () => {
    expect(supportFor(['DOCTOR_SUPPORT'])?.modules.map((m) => [m.name, m.path])).toEqual([
      ['Help Desk', '/doctor-support'],
    ]);
    expect(supportFor(['CHAT'])?.modules.map((m) => m.name)).toEqual(['Chat']);
  });

  it('the role editor keeps each page’s own permission and name, not the group', () => {
    const names = INITIAL_MODULES.map((m) => [m.slug, m.name]);
    expect(names).toContainEqual(['PATIENT_SUPPORT', 'Patient Support']);
    expect(names).toContainEqual(['DOCTOR_SUPPORT', 'Doctor Support']);
    expect(INITIAL_MODULES.map((m) => m.name)).not.toContain('Help Desk');
  });
});
