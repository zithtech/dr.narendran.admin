import { fireEvent, screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  NAVIGATION_CATEGORIES,
  PATIENT_NAV_CATEGORIES,
} from '../components/navigation/navigationConfig';
import PatientPortalLayout from '../components/PatientPortalLayout';
import SidebarLayout from '../components/SidebarLayout';
import { PermissionProvider } from '../context/PermissionContext';
import { patientPathFor } from '../features/notifications/lib/notificationRoutes';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const grant = (slug: string, can_read = true) => ({ module_slug: slug, can_read });

function renderPortal(
  permissions: ReturnType<typeof grant>[],
  explicitModules?: string[],
  initialEntry = '/patient/dashboard',
) {
  vi.mocked(api.get).mockImplementation((url: string) => {
    if (url === '/rbac/portal-modules/me') {
      return Promise.resolve({
        data: {
          permissions,
          ...(explicitModules ? { explicitModules } : {}),
        },
      });
    }
    if (url === 'notifications/unread-count') return Promise.resolve({ data: { count: 3 } });
    if (url === 'notifications') return Promise.resolve({ data: { data: [], meta: {} } });
    return Promise.resolve({ data: {} });
  });
  renderWithProviders(
    <PermissionProvider>
      <Routes>
        <Route path="/patient" element={<PatientPortalLayout />}>
          <Route path="dashboard" element={<p>Dashboard page</p>} />
          <Route path="doctors" element={<p>Doctors page</p>} />
          <Route path="appointments" element={<p>Appointments page</p>} />
          <Route path="medical-records" element={<p>Medical Records page</p>} />
          <Route path="prescriptions" element={<p>Prescriptions page</p>} />
          <Route path="notifications" element={<p>Notifications page</p>} />
          <Route path="admission" element={<p>My Admission page</p>} />
          <Route path="support" element={<p>Patient Support page</p>} />
          <Route path="chat" element={<p>Chat page</p>} />
        </Route>
        <Route element={<SidebarLayout />}>
          <Route path="/users" element={<p>User Accounts page</p>} />
          <Route path="/hospitals" element={<p>Hospitals page</p>} />
        </Route>
      </Routes>
    </PermissionProvider>,
    { initialEntries: [initialEntry] },
  );
}

const tabs = () =>
  within(screen.getByRole('navigation', { name: 'Navigation Tabs' }))
    .getAllByRole('button')
    .map((b) => b.textContent);

describe('patient portal navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('adminToken', 'test');
    localStorage.setItem('adminRole', 'Patient');
  });
  afterEach(() => localStorage.clear());

  it('uses the staff menu names, icons and order', () => {
    const staff = NAVIGATION_CATEGORIES.map((c) => c.key);
    const keys = PATIENT_NAV_CATEGORIES.map((c) => c.key);
    expect(keys).toEqual(staff.filter((k) => keys.includes(k)));
    for (const cat of PATIENT_NAV_CATEGORIES) {
      const match = NAVIGATION_CATEGORIES.find((c) => c.key === cat.key);
      expect([cat.name, cat.icon]).toEqual([match?.name, match?.icon]);
      expect(cat.modules.every((m) => m.path.startsWith('/patient/'))).toBe(true);
    }
  });

  it('shows the staff style menus and opens patient pages from them', async () => {
    renderPortal(
      ['DASHBOARD', 'DOCTORS', 'APPOINTMENTS', 'PRESCRIPTIONS', 'MEDICAL_RECORDS'].map((s) =>
        grant(s),
      ),
    );
    const clinical = await screen.findByRole('button', { name: 'Clinical' });
    expect(tabs()).toEqual(['Dashboard', 'Clinical', 'Operations']);
    fireEvent.click(clinical);
    expect(await screen.findByText('Doctors page')).toBeInTheDocument();
    // The patient's groups: Doctors & Appointments is open (it holds the current page).
    expect(screen.getByRole('button', { name: 'Doctors & Appointments' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'Doctors & Booking' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'My Appointments' })).toBeInTheDocument();
    // My Health starts folded; its pages show once opened.
    expect(screen.queryByRole('button', { name: 'Medical Records' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'My Health submenu' }));
    expect(screen.getByRole('button', { name: 'My Admission' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Medical Records' }));
    expect(await screen.findByText('Medical Records page')).toBeInTheDocument();
  });

  it('still hides menus the patient has no permission for', async () => {
    renderPortal([
      grant('DASHBOARD'),
      grant('DOCTORS'),
      grant('APPOINTMENTS', false),
      grant('PRESCRIPTIONS', false),
      grant('MEDICAL_RECORDS', false),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Clinical' }));
    expect(await screen.findByText('Doctors page')).toBeInTheDocument();
    expect(tabs()).toEqual(['Dashboard', 'Clinical']);
    expect(screen.queryByRole('button', { name: 'My Appointments' })).not.toBeInTheDocument();
  });

  it("always shows My Admission, the patient's own data, without a module permission", async () => {
    renderPortal([grant('DASHBOARD')]);
    fireEvent.click(await screen.findByRole('button', { name: 'Clinical' }));
    expect(await screen.findByText('My Admission page')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'My Admission' })).toBeInTheDocument();
    // Staff modules stay hidden: the patient is not given the admin Bed Booking page.
    expect(screen.queryByRole('button', { name: 'Bed Booking' })).not.toBeInTheDocument();
  });

  it('shows Patient Chat when the role has the Chat permission', async () => {
    renderPortal([grant('DASHBOARD'), grant('CHAT')]);
    fireEvent.click(await screen.findByRole('button', { name: 'Support' }));
    expect(await screen.findByText('Chat page')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Patient Chat' })).toBeInTheDocument();
  });

  it('leaves Patient Chat out without the Chat permission', async () => {
    renderPortal([grant('DASHBOARD'), grant('DOCTORS'), grant('CHAT', false)]);
    await screen.findByRole('button', { name: 'Clinical' });
    expect(tabs()).toEqual(['Dashboard', 'Clinical']);
  });

  it('opens the notifications page inside the patient portal', async () => {
    renderPortal([grant('DASHBOARD')]);
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 3 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: /View all notifications/ }));
    expect(await screen.findByText('Notifications page')).toBeInTheDocument();
  });

  it('opens notifications on patient pages only', () => {
    const open = (entityType: string) => patientPathFor({ entityType, entityId: 'x1' });
    expect(open('APPOINTMENT')).toBe('/patient/appointments');
    expect(open('PRESCRIPTION')).toBe('/patient/prescriptions/x1');
    expect(open('MEDICAL_RECORD')).toBe('/patient/medical-records');
    expect(open('CONVERSATION')).toBe('/patient/chat?conversationId=x1');
    expect(open('SOMETHING_ELSE')).toBeNull();
  });

  it('keeps Default Package unchanged when only Patient default modules including AVAILABILITY are granted', async () => {
    renderPortal(
      [
        'DASHBOARD',
        'DOCTORS',
        'AVAILABILITY',
        'APPOINTMENTS',
        'PRESCRIPTIONS',
        'MEDICAL_RECORDS',
      ].map((s) => grant(s)),
      [],
    );
    const clinical = await screen.findByRole('button', { name: 'Clinical' });
    expect(tabs()).toEqual(['Dashboard', 'Clinical', 'Operations']);
    fireEvent.click(clinical);
    expect(await screen.findByText('Doctors page')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Availability & Slots' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Location Management' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Alliances – Doctor Management' }),
    ).not.toBeInTheDocument();
  });

  it('displays all 17 RBAC modules assigned to Patient without leaking unassigned modules like Chat, Settings, or Attendance', async () => {
    const assigned17 = [
      'DASHBOARD',
      'DOCTORS',
      'AVAILABILITY',
      'APPOINTMENTS',
      'MEDICAL_RECORDS',
      'PRESCRIPTIONS',
      'HOSPITALS',
      'BRANCHES',
      'LABS',
      'PHARMACY',
      'INVENTORY',
      'ORDERS',
      'USERS',
      'STAFF',
      'ROLES',
      'PATIENT_SUPPORT',
      'REVIEWS',
    ];
    renderPortal(
      assigned17.map((s) => grant(s)),
      assigned17,
    );

    expect(await screen.findByRole('button', { name: 'Administration' })).toBeInTheDocument();
    expect(tabs()).toEqual([
      'Dashboard',
      'Clinical',
      'Network',
      'Operations',
      'Administration',
      'Support',
    ]);

    // Default package patient pages stay tailored while extra modules appear in their categories
    fireEvent.click(screen.getByRole('button', { name: 'Clinical' }));
    // Doctors & Appointments (open: it holds the current page) gathers the patient's and the staff pages.
    expect(await screen.findByRole('button', { name: 'Doctors & Booking' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Doctors & Appointments' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: 'My Appointments' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Availability & Slots' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ratings & Reviews' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'My Health submenu' }));
    expect(screen.getByRole('button', { name: 'Medical Records' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Location Management' })).not.toBeInTheDocument();

    // Navigating to an RBAC-assigned Administration module renders cleanly inside SidebarLayout with Patient nav
    fireEvent.click(screen.getByRole('button', { name: 'Administration' }));
    expect(await screen.findByText('User Accounts page')).toBeInTheDocument();
    expect(tabs()).toEqual([
      'Dashboard',
      'Clinical',
      'Network',
      'Operations',
      'Administration',
      'Support',
    ]);
    expect(screen.getByRole('button', { name: 'User Accounts' })).toBeInTheDocument();
    // Workforce holds Staff Management for this patient; it starts folded.
    fireEvent.click(screen.getByRole('button', { name: 'Workforce submenu' }));
    expect(screen.getByRole('button', { name: 'Staff Management' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Roles & Permissions' })).toBeInTheDocument();
    // USERS / ROLES / STAFF must NOT unlock Settings, Attendance & Shifts, or Client Portals
    expect(screen.queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Attendance & Shifts' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Client Portals' })).not.toBeInTheDocument();

    // Support shows ONLY Patient Support; Chat stays hidden because CHAT was NOT assigned
    fireEvent.click(screen.getByRole('button', { name: 'Support' }));
    expect(await screen.findByRole('button', { name: 'Patient Support' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chat' })).not.toBeInTheDocument();

    // Returning from SidebarLayout to Network or Dashboard stays consistent
    fireEvent.click(screen.getByRole('button', { name: 'Network' }));
    expect(await screen.findByText('Hospitals page')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
  });
});
