import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { MobileNavDrawer } from '../components/navigation/MobileNavDrawer';
import {
  filterNavigationByPermissions,
  findActiveNavigation,
  NAVIGATION_CATEGORIES,
  navPages,
  removeHiddenModules,
} from '../components/navigation/navigationConfig';
import { SubNavbar } from '../components/navigation/SubNavbar';
import { TopNavbar } from '../components/navigation/TopNavbar';

describe('Top Navigation Restructuring', () => {
  it('defines the 6 required top-level navigation categories with correct modules', () => {
    const categoryKeys = NAVIGATION_CATEGORIES.map((c) => c.key);
    expect(categoryKeys).toEqual([
      'dashboard',
      'clinical',
      'network',
      'operations',
      'administration',
      'support',
    ]);

    // 1. Dashboard: Dashboard
    const dashboardCat = NAVIGATION_CATEGORIES.find((c) => c.key === 'dashboard')!;
    expect(dashboardCat.name).toBe('Dashboard');
    expect(dashboardCat.modules.map((m) => m.name)).toEqual(['Dashboard']);

    // 2. Clinical: the Doctors Hub, Patients, Appointments and Admission groups
    const clinicalCat = NAVIGATION_CATEGORIES.find((c) => c.key === 'clinical')!;
    expect(clinicalCat.name).toBe('Clinical');
    expect(clinicalCat.modules.filter((m) => !m.hiddenFromMenu).map((m) => m.name)).toEqual([
      'Doctors Hub',
      'Patients',
      'Appointments',
      'Admission',
    ]);

    // 3. Network: the Facilities, Partners and Referrals & Alliances groups
    const networkCat = NAVIGATION_CATEGORIES.find((c) => c.key === 'network')!;
    expect(networkCat.name).toBe('Network');
    expect(networkCat.modules.map((m) => m.name)).toEqual([
      'Facilities',
      'Partners',
      'Referrals & Alliances',
    ]);

    // 4. Operations: the Pharmacy group, Prescription, and Orders (hidden from the menu)
    const operationsCat = NAVIGATION_CATEGORIES.find((c) => c.key === 'operations')!;
    expect(operationsCat.name).toBe('Operations');
    expect(operationsCat.modules.map((m) => m.name)).toEqual(['Pharmacy', 'Prescription', 'Orders']);

    // 5. Administration: the Users & Access and Workforce groups, and Settings
    const adminCat = NAVIGATION_CATEGORIES.find((c) => c.key === 'administration')!;
    expect(adminCat.name).toBe('Administration');
    expect(adminCat.modules.map((m) => m.name)).toEqual(['Users & Access', 'Workforce', 'Settings']);

    // 6. Support: the Help Desk group and Chat
    const supportCat = NAVIGATION_CATEGORIES.find((c) => c.key === 'support')!;
    expect(supportCat.name).toBe('Support');
    expect(supportCat.modules.map((m) => m.name)).toEqual(['Help Desk', 'Chat']);
  });

  it('correctly detects active category and module from URL pathname', () => {
    // Clinical: /appointments/today
    const resToday = findActiveNavigation('/appointments/today', NAVIGATION_CATEGORIES);
    expect(resToday.activeCategory?.name).toBe('Clinical');
    expect(resToday.activeModule?.name).toBe('Appointments');

    // Network: /hospitals
    const resHosp = findActiveNavigation('/hospitals', NAVIGATION_CATEGORIES);
    expect(resHosp.activeCategory?.name).toBe('Network');
    expect(resHosp.activeModule?.name).toBe('Facilities');

    // Operations: /inventory
    const resInv = findActiveNavigation('/inventory', NAVIGATION_CATEGORIES);
    expect(resInv.activeCategory?.name).toBe('Operations');
    expect(resInv.activeModule?.name).toBe('Pharmacy');

    // Operations: /medicine-packages (Medicine Package)
    const resMedPkg = findActiveNavigation('/medicine-packages', NAVIGATION_CATEGORIES);
    expect(resMedPkg.activeCategory?.name).toBe('Operations');
    expect(resMedPkg.activeModule?.name).toBe('Pharmacy');

    // Operations: /prescriptions (Prescription)
    const resRx = findActiveNavigation('/prescriptions', NAVIGATION_CATEGORIES);
    expect(resRx.activeCategory?.name).toBe('Operations');
    expect(resRx.activeModule?.name).toBe('Prescription');

    // Clinical: /availability (Availability & Slots)
    const resAvail = findActiveNavigation('/availability', NAVIGATION_CATEGORIES);
    expect(resAvail.activeCategory?.name).toBe('Clinical');
    expect(resAvail.activeModule?.name).toBe('Doctors Hub');

    // Administration: /client-portals (Client Portals)
    const resPortals = findActiveNavigation('/client-portals', NAVIGATION_CATEGORIES);
    expect(resPortals.activeCategory?.name).toBe('Administration');
    expect(resPortals.activeModule?.name).toBe('Users & Access');

    // Administration: /roles
    const resRoles = findActiveNavigation('/roles', NAVIGATION_CATEGORIES);
    expect(resRoles.activeCategory?.name).toBe('Administration');
    expect(resRoles.activeModule?.name).toBe('Users & Access');

    // Support: /doctor-support
    const resDocSup = findActiveNavigation('/doctor-support', NAVIGATION_CATEGORIES);
    expect(resDocSup.activeCategory?.name).toBe('Support');
    expect(resDocSup.activeModule?.name).toBe('Help Desk');
  });

  it('renders all main categories in the Top Navbar and highlights the active category', () => {
    const clinicalCat = NAVIGATION_CATEGORIES.find((c) => c.key === 'clinical')!;
    const doctorsMod = clinicalCat.modules[0]!;
    const onSelectCategory = vi.fn();
    const onSelectModule = vi.fn();
    const onLogout = vi.fn();

    render(
      <MemoryRouter>
        <TopNavbar
          categories={NAVIGATION_CATEGORIES}
          activeCategory={clinicalCat}
          activeModule={doctorsMod}
          onSelectCategory={onSelectCategory}
          onSelectModule={onSelectModule}
          currentUsername="Dr Admin"
          currentRole="Super Administrator"
          userInitials="DA"
          onLogout={onLogout}
          isMobileMenuOpen={false}
          onToggleMobileMenu={vi.fn()}
        />
      </MemoryRouter>,
    );

    // Verify Brand
    expect(screen.getByText('HMS Admin')).toBeInTheDocument();
    expect(screen.getByText('Dr Narendran')).toBeInTheDocument();

    // Verify all 6 Categories are rendered
    expect(screen.getByRole('button', { name: /Dashboard/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Clinical/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Network/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Operations/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Administration/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Support/i })).toBeInTheDocument();

    // Verify Clinical is highlighted as active page
    const clinicalBtn = screen.getByRole('button', { name: /Clinical/i });
    expect(clinicalBtn).toHaveAttribute('aria-current', 'page');
    expect(clinicalBtn.className).toContain('is-active');

    // Clicking a category calls onSelectCategory
    const networkBtn = screen.getByRole('button', { name: /Network/i });
    fireEvent.click(networkBtn);
    expect(onSelectCategory).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'network', name: 'Network' }),
    );

    // Verify user card and logout
    expect(screen.getByText('Dr Admin')).toBeInTheDocument();
    expect(screen.getByText('Super Administrator')).toBeInTheDocument();
    const logoutBtn = screen.getByRole('button', { name: /Sign out/i });
    fireEvent.click(logoutBtn);
    expect(onLogout).toHaveBeenCalled();
  });

  it('renders respective submodules in SubNavbar sidebar when a category is selected and highlights active module', () => {
    const clinicalCat = NAVIGATION_CATEGORIES.find((c) => c.key === 'clinical')!;
    const appointmentsMod = clinicalCat.modules.find((m) => m.name === 'Appointments')!;
    const onSelectModule = vi.fn();

    render(
      <MemoryRouter>
        <SubNavbar
          activeCategory={clinicalCat}
          activeModule={appointmentsMod}
          onSelectModule={onSelectModule}
        />
      </MemoryRouter>,
    );

    // Category header in sidebar
    expect(screen.getByText('Clinical')).toBeInTheDocument();

    // Respective submodules
    // Every group, and the pages of the open one (Appointments, which holds the current page).
    for (const name of ['Doctors Hub', 'Patients', 'Appointments', 'Admission', "Today's Schedule"]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    // Other groups start folded; their pages show once opened.
    expect(screen.queryByRole('button', { name: 'Ratings & Reviews' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Doctors Hub submenu' }));
    expect(screen.getByRole('button', { name: 'Ratings & Reviews' })).toBeInTheDocument();

    // Appointments is active
    const apptBtn = screen.getByRole('button', { name: 'Appointments' });
    expect(apptBtn).toHaveAttribute('aria-current', 'page');
    expect(apptBtn.className).toContain('is-active');

    // Clicking module calls onSelectModule
    const patientsBtn = screen.getByRole('button', { name: 'Patients' });
    fireEvent.click(patientsBtn);
    expect(onSelectModule).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Patients', path: '/patients' }),
    );
  });

  it('renders mobile navigation drawer with categories and submodules', () => {
    const operationsCat = NAVIGATION_CATEGORIES.find((c) => c.key === 'operations')!;
    const inventoryMod = operationsCat.modules.find((m) => m.name === 'Pharmacy')!;
    const onClose = vi.fn();
    const onSelectModule = vi.fn();

    render(
      <MobileNavDrawer
        isOpen={true}
        onClose={onClose}
        categories={NAVIGATION_CATEGORIES}
        activeCategory={operationsCat}
        activeModule={inventoryMod}
        onSelectModule={onSelectModule}
        currentUsername="Dr Admin"
        currentRole="Administrator"
        userInitials="DA"
        onLogout={vi.fn()}
      />,
    );

    // Verify operations submodules are displayed
    expect(screen.getByRole('button', { name: /Pharmacy/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Medicine Inventory/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Medicine Package/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Prescription/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Orders/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lab Services/i })).toBeInTheDocument();

    // Clicking a module calls onSelectModule and onClose
    const ordersBtn = screen.getByRole('button', { name: /Orders/i });
    fireEvent.click(ordersBtn);
    expect(onSelectModule).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Orders', path: '/orders' }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('filters navigation by RBAC permissions', () => {
    const filtered = filterNavigationByPermissions(
      NAVIGATION_CATEGORIES,
      ['DOCTORS', 'APPOINTMENTS', 'USERS', 'CLIENT_PORTALS'],
      false,
    );

    const keys = filtered.map((c) => c.key);
    // Dashboard (always), Clinical (Doctors, Appointments), Administration (Client Portals, User Accounts)
    expect(keys).toContain('dashboard');
    expect(keys).toContain('clinical');
    expect(keys).toContain('administration');
    // Network has no allowed slugs -> excluded
    expect(keys).not.toContain('network');

    const clinical = filtered.find((c) => c.key === 'clinical')!;
    const modNames = clinical.modules.map((m) => m.name);
    expect(modNames).toEqual(['Doctors Hub', 'Appointments']);
    const doctorsHub = clinical.modules.find((m) => m.name === 'Doctors Hub')!;
    // Only the pages allowed: Doctors, not Availability & Slots or Ratings & Reviews.
    expect(doctorsHub.children?.map((c) => c.name)).toEqual(['Doctors']);

    const admin = filtered.find((c) => c.key === 'administration')!;
    expect(admin.modules.map((m) => m.name)).toEqual(['Users & Access']);
    // Only the pages allowed: User Accounts and Client Portals, not Roles & Permissions.
    expect(admin.modules[0]?.children?.map((c) => c.name)).toEqual([
      'User Accounts',
      'Client Portals',
    ]);
  });

  it('leaves Doctor Attendance and Orders out of the menus but keeps their pages recognised', () => {
    const modules = (cats: typeof NAVIGATION_CATEGORIES) => cats.flatMap((c) => c.modules.map((m) => m.name));
    const menu = modules(removeHiddenModules(NAVIGATION_CATEGORIES));
    expect(menu).toEqual(
      modules(NAVIGATION_CATEGORIES).filter((name) => !['Doctor Attendance', 'Orders'].includes(name)),
    );
    // The staff Attendance & Shifts page (now under Workforce) stays in the menu.
    const menuPages = removeHiddenModules(NAVIGATION_CATEGORIES).flatMap((c) =>
      navPages(c.modules).map((m) => m.name),
    );
    expect(menuPages).toContain('Attendance & Shifts');

    const active = findActiveNavigation('/doctor/attendance', NAVIGATION_CATEGORIES);
    expect(active.activeCategory?.name).toBe('Clinical');
    expect(active.activeModule?.slug).toBe('DOCTOR_ATTENDANCE');
    expect(findActiveNavigation('/orders', NAVIGATION_CATEGORIES).activeModule?.slug).toBe('ORDERS');
  });

  it('drops a category whose only module is hidden', () => {
    const only = filterNavigationByPermissions(NAVIGATION_CATEGORIES, ['DOCTOR_ATTENDANCE'], false);
    expect(only.map((c) => c.key)).toEqual(['dashboard', 'clinical']);
    expect(removeHiddenModules(only).map((c) => c.key)).toEqual(['dashboard']);
  });

  it('lists sub-pages in the page dropdown so Existing Patients is reachable without the sidebar', () => {
    const clinicalCat = NAVIGATION_CATEGORIES.find((c) => c.key === 'clinical')!;
    const patientsMod = clinicalCat.modules.find((m) => m.slug === 'PATIENTS')!;
    const onSelectCategory = vi.fn();

    render(
      <MemoryRouter initialEntries={['/patients']}>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <TopNavbar
                  categories={NAVIGATION_CATEGORIES}
                  activeCategory={clinicalCat}
                  activeModule={patientsMod}
                  onSelectCategory={onSelectCategory}
                />
                <LocationProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    const trigger = screen.getByTestId('mobile-nav-dropdown-trigger');
    expect(trigger).toHaveTextContent('All Patients');
    fireEvent.click(trigger);

    const menu = screen.getByTestId('mobile-nav-dropdown-menu');
    const allPatients = within(menu).getByRole('option', { name: 'All Patients' });
    const existing = within(menu).getByRole('option', { name: 'Existing Patients' });
    expect(allPatients).toHaveAttribute('aria-selected', 'true');
    expect(existing).toHaveAttribute('aria-selected', 'false');
    // The parent row is not ticked as well as its active sub-page
    expect(within(menu).getByRole('option', { name: 'Patients' })).toHaveAttribute(
      'aria-selected',
      'false',
    );

    fireEvent.click(existing);
    expect(screen.getByTestId('location')).toHaveTextContent('/existing-patients');
    expect(screen.queryByTestId('mobile-nav-dropdown-menu')).not.toBeInTheDocument();
    expect(trigger).toHaveTextContent('Existing Patients');
  });
});

function LocationProbe() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}
