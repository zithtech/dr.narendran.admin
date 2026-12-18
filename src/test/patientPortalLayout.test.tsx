import { fireEvent, screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NAVIGATION_CATEGORIES, PATIENT_NAV_CATEGORIES } from '../components/navigation/navigationConfig';
import PatientPortalLayout from '../components/PatientPortalLayout';
import { PermissionProvider } from '../context/PermissionContext';
import { patientPathFor } from '../features/notifications/lib/notificationRoutes';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const grant = (slug: string, can_read = true) => ({ module_slug: slug, can_read });

function renderPortal(permissions: ReturnType<typeof grant>[]) {
  vi.mocked(api.get).mockImplementation((url: string) => {
    if (url === '/rbac/portal-modules/me') return Promise.resolve({ data: { permissions } });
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
          <Route path="notifications" element={<p>Notifications page</p>} />
          <Route path="chat" element={<p>Chat page</p>} />
        </Route>
      </Routes>
    </PermissionProvider>,
    { initialEntries: ['/patient/dashboard'] },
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
    renderPortal(['DASHBOARD', 'DOCTORS', 'APPOINTMENTS', 'PRESCRIPTIONS', 'MEDICAL_RECORDS'].map((s) => grant(s)));
    const clinical = await screen.findByRole('button', { name: 'Clinical' });
    expect(tabs()).toEqual(['Dashboard', 'Clinical', 'Operations']);
    fireEvent.click(clinical);
    expect(await screen.findByText('Doctors page')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'My Appointments' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Medical Records' })).toBeInTheDocument();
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
});
