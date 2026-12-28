import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { NAVIGATION_CATEGORIES } from '../components/navigation/navigationConfig';
import { SidebarNavList } from '../components/navigation/SidebarNavList';
import { useSidebarCollapsed } from '../hooks/useSidebarCollapsed';

// Clinical (all menu groups) plus one plain page, Prescription.
const prescription = NAVIGATION_CATEGORIES.find((c) => c.key === 'operations')!.modules.find(
  (m) => m.name === 'Prescription',
)!;
const modules = [...NAVIGATION_CATEGORIES.find((c) => c.key === 'clinical')!.modules, prescription];
const patients = modules.find((m) => m.name === 'Patients')!;

const renderList = (path = '/existing-patients', iconsOnly = false) => {
  const onSelectModule = vi.fn();
  const onNavigate = vi.fn();
  render(
    <MemoryRouter initialEntries={[path]}>
      <SidebarNavList
        modules={modules}
        activeModule={patients}
        onSelectModule={onSelectModule}
        onNavigate={onNavigate}
        iconsOnly={iconsOnly}
      />
    </MemoryRouter>,
  );
  return { onSelectModule, onNavigate };
};

describe('SidebarNavList', () => {
  it('marks the current sub page and its parent', () => {
    renderList();
    expect(screen.getByRole('button', { name: 'Existing Patients' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'All Patients' })).not.toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Patients' })).toHaveClass('is-active');
  });

  it('folds and unfolds a submenu without navigating', () => {
    const { onSelectModule } = renderList();
    const toggle = screen.getByRole('button', { name: 'Patients submenu' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'All Patients' })).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'All Patients' })).toBeInTheDocument();
    expect(onSelectModule).not.toHaveBeenCalled();
  });

  it('opens pages and sub pages', () => {
    const { onSelectModule, onNavigate } = renderList();
    fireEvent.click(screen.getByRole('button', { name: 'Appointments' }));
    expect(onSelectModule).toHaveBeenCalledWith(expect.objectContaining({ path: '/appointments' }));
    fireEvent.click(screen.getByRole('button', { name: 'All Patients' }));
    expect(onNavigate).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'All Patients' })).toHaveClass('is-active');
  });

  it('icons only: opens pages directly and sub pages from a menu', async () => {
    const { onSelectModule, onNavigate } = renderList('/existing-patients', true);
    fireEvent.click(screen.getByRole('button', { name: 'Prescription' }));
    expect(onSelectModule).toHaveBeenCalledOnce();

    expect(screen.queryByText('All Patients')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Patients' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'All Patients' }));
    expect(onNavigate).toHaveBeenCalledOnce();
    expect(onSelectModule).toHaveBeenCalledOnce();
  });
});

describe('useSidebarCollapsed', () => {
  it('starts open and remembers the choice', () => {
    localStorage.clear();
    const { result } = renderHook(() => useSidebarCollapsed());
    expect(result.current[0]).toBe(false);
    act(() => result.current[1]());
    expect(result.current[0]).toBe(true);
    expect(renderHook(() => useSidebarCollapsed()).result.current[0]).toBe(true);
    localStorage.clear();
  });
});
