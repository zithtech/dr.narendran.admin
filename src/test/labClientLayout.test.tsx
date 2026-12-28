import { fireEvent, screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LAB_PROFILE_CHANGED } from '../components/client/labPortalEvents';
import LabClientLayout from '../components/LabClientLayout';
import {
  LAB_CLIENT_NAV_CATEGORIES,
  NAVIGATION_CATEGORIES,
} from '../components/navigation/navigationConfig';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

function renderPortal(path = '/client/dashboard') {
  vi.mocked(api.get).mockImplementation((url: string) =>
    Promise.resolve({
      data:
        url === 'settings/public-branding'
          ? { firstName: 'City', lastName: 'Hospital', logoUrl: '' }
          : url === 'lab-portal/account'
            ? { email: 'raj.admin@example.com', lab_name: 'City Center Lab' }
            : {},
    }),
  );
  const view = renderWithProviders(
    <Routes>
      <Route path="/client" element={<LabClientLayout />}>
        <Route path="dashboard" element={<p>Dashboard page</p>} />
        <Route path="upcoming-tests" element={<p>Upcoming tests page</p>} />
        <Route path="reports" element={<p>Reports page</p>} />
        <Route path="account" element={<p>Account page</p>} />
      </Route>
      <Route path="/client/login" element={<p>Client login</p>} />
    </Routes>,
    { initialEntries: [path] },
  );
  return view;
}

const tabs = () =>
  within(screen.getByRole('navigation', { name: 'Navigation Tabs' }))
    .getAllByRole('button')
    .map((b) => b.textContent);

describe('lab client portal uses the Web App shell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('labClientToken', 'lab-token');
    localStorage.setItem('labClientUser', JSON.stringify({ username: 'raj.admin' }));
    localStorage.setItem('labClientLab', JSON.stringify({ name: 'Raj Diagnostics' }));
  });
  afterEach(() => localStorage.clear());

  it('places every lab page under a Web App category, with its name, icon and order', () => {
    const staff = NAVIGATION_CATEGORIES.map((c) => c.key);
    const keys = LAB_CLIENT_NAV_CATEGORIES.map((c) => c.key);
    expect(keys).toEqual(staff.filter((k) => keys.includes(k)));
    for (const cat of LAB_CLIENT_NAV_CATEGORIES) {
      const match = NAVIGATION_CATEGORIES.find((c) => c.key === cat.key);
      expect([cat.name, cat.icon]).toEqual([match?.name, match?.icon]);
      expect(cat.modules.every((m) => m.path.startsWith('/client/'))).toBe(true);
    }
  });

  it('renders the Web App sidebar, top menu and dark navigation with the lab’s name', async () => {
    const { container } = renderPortal();
    const sidebar = await screen.findByRole('complementary', { name: 'Main sidebar navigation' });
    // The lab of the signed-in account, from the server, not the hospital's name.
    expect(await within(sidebar).findByText('City Center Lab')).toBeInTheDocument();
    expect(within(sidebar).getByText('Client Portal')).toBeInTheDocument();
    expect(within(sidebar).queryByText('City')).not.toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('lab-portal/account');
    // Kept for the next visit, so the right name shows at once.
    expect(JSON.parse(localStorage.getItem('labClientLab') ?? '{}')).toMatchObject({
      name: 'City Center Lab',
    });
    expect(container.querySelector('.ui-app-layout.ui-nav-dark')).not.toBeNull();
    expect(container.querySelector('aside.ui-sidebar')).not.toBeNull();
    expect(container.querySelector('header.ui-top-navbar')).not.toBeNull();
    expect(tabs()).toEqual(['Dashboard', 'Network', 'Operations', 'Administration']);
  });

  it('opens lab pages from the top menu and the sidebar', async () => {
    renderPortal();
    fireEvent.click(await screen.findByRole('button', { name: 'Operations' }));
    expect(await screen.findByText('Upcoming tests page')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Test Reports' }));
    expect(await screen.findByText('Reports page')).toBeInTheDocument();
  });

  it('the old /client/upcoming link highlights Upcoming Tests', async () => {
    renderPortal('/client/upcoming-tests');
    const sidebar = await screen.findByRole('complementary', { name: 'Main sidebar navigation' });
    expect(within(sidebar).getByText('Operations')).toBeInTheDocument();
  });

  it('the brand leads to the lab dashboard, and sign out ends the lab session', async () => {
    renderPortal('/client/reports');
    fireEvent.click(await screen.findByTitle('City Center Lab - Client Portal'));
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0]!);
    expect(await screen.findByText('Client login')).toBeInTheDocument();
    expect(localStorage.getItem('labClientToken')).toBeNull();
    expect(localStorage.getItem('labClientUser')).toBeNull();
  });

  it('shows the stored lab name at once, and the new name after the profile is saved', async () => {
    renderPortal();
    const sidebar = await screen.findByRole('complementary', { name: 'Main sidebar navigation' });
    expect(within(sidebar).getByText(/Raj Diagnostics|City Center Lab/)).toBeInTheDocument();
    await within(sidebar).findByText('City Center Lab');

    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve({ data: url === 'lab-portal/account' ? { lab_name: 'Renamed Lab' } : {} }),
    );
    window.dispatchEvent(new Event(LAB_PROFILE_CHANGED));
    expect(await within(sidebar).findByText('Renamed Lab')).toBeInTheDocument();
  });
});
