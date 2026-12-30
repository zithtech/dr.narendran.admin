import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LocationManagementPage } from '../features/locations/pages/LocationManagementPage';
import api from '../utils/api';
import { withPaging } from './paged';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
  }),
}));

const doctors = [
  { id: 'd1', name: 'Demo One', doctor_code: 'DOC_01', status: 'ACTIVE', locations_count: 3 },
  { id: 'd2', name: 'Dr. Demo Two', doctor_code: 'DOC_02', status: 'ACTIVE', locations_count: 0 },
];
const base = { doctor_id: 'd1', address: 'Demo Street', map_link: null, status: 'Active' };
const locations = [
  { ...base, id: 'l1', location_name: 'Main Clinic', is_primary: true },
  { ...base, id: 'l2', location_name: 'Second Clinic', is_primary: false },
];

const renderPage = (path: string) =>
  render(
    <AntApp>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/locations" element={<LocationManagementPage />} />
          <Route path="/locations/:doctorId" element={<LocationManagementPage />} />
        </Routes>
      </MemoryRouter>
    </AntApp>,
  );

describe('LocationManagementPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(api.get).mockImplementation(
      withPaging(
        (url: string) => Promise.resolve({ data: url === 'doctors' ? doctors : locations }),
        {
          doctors: {
            stats: { active: 2, locations: 3, withLocation: 1, several: 1, most: 3 },
            texts: { most: 'Demo One' },
          },
        },
      ),
    );
    vi.mocked(api.put).mockResolvedValue({ data: {} });
    vi.mocked(api.delete).mockResolvedValue({ data: {} });
  });

  it('counts the locations, opens a doctor and leads back to the list', async () => {
    renderPage('/locations');
    const summary = await screen.findByRole('list', { name: 'Location summary' });
    await waitFor(() => {
      expect(summary).toHaveTextContent('Practice locations31.5 per doctor');
    });
    expect(summary).toHaveTextContent('Most locations3Dr. Demo One');
    expect(summary).toHaveTextContent('No location yet150% of doctors');

    fireEvent.click(screen.getByRole('button', { name: 'Manage Locations of Dr. Demo One' }));
    expect(await screen.findByRole('heading', { name: 'Dr. Demo One' })).toBeInTheDocument();
    expect(await screen.findByText('Main Clinic')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Back to All Doctors' }));
    expect(await screen.findByRole('heading', { name: 'Location Management' })).toBeInTheDocument();
  });

  it('opens a drawer with the locations from the name, the row and the View icon', async () => {
    renderPage('/locations');
    const name = await screen.findByRole('button', { name: 'Dr. Demo One' });
    const row = name.closest('tr')!;
    for (const target of [
      name,
      within(row).getByText('3 Locations'),
      within(row).getByRole('button', { name: 'View Dr. Demo One' }),
    ]) {
      fireEvent.click(target);
      const drawer = await screen.findByRole('dialog');
      expect(drawer).toHaveClass('profile-drawer');
      expect(await within(drawer).findByText('Main Clinic')).toBeInTheDocument();
      expect(within(drawer).getByText('Second Clinic')).toBeInTheDocument();
      fireEvent.click(within(drawer).getByRole('button', { name: 'Close details' }));
    }
    expect(api.get).toHaveBeenCalledWith('doctors/d1/locations/all');

    fireEvent.click(name);
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Manage Locations' }),
    );
    expect(await screen.findByRole('button', { name: 'Back to All Doctors' })).toBeInTheDocument();
  });

  it('protects the primary location and deletes another one only after confirming', async () => {
    renderPage('/locations/d1');
    expect(await screen.findByRole('button', { name: 'Delete Main Clinic' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Delete Second Clinic' }));
    const dialog = await screen.findByRole('dialog');
    expect(api.delete).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Location' }));
    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith('doctors/d1/locations/l2');
    });
  });

  it('makes another location primary', async () => {
    renderPage('/locations/d1');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Make Second Clinic the primary location' }),
    );
    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith('doctors/d1/locations/l2/primary');
    });
  });

  // BUG-0290: a save sends only its own request; the list changes in the browser.
  describe('saves without loading again', () => {
    const gets = (url: string) =>
      vi.mocked(api.get).mock.calls.filter(([u]) => u === url).length;

    it('opens a doctor from the table without loading every doctor again', async () => {
      renderPage('/locations');
      fireEvent.click(
        await screen.findByRole('button', { name: 'Manage Locations of Dr. Demo One' }),
      );
      expect(await screen.findByRole('heading', { name: 'Dr. Demo One' })).toBeInTheDocument();
      expect(gets('doctors')).toBe(1);
    });

    it('loads only the doctor it shows when opened by its address', async () => {
      renderPage('/locations/d1');
      expect(await screen.findByRole('heading', { name: 'Dr. Demo One' })).toBeInTheDocument();
      expect(api.get).toHaveBeenCalledWith('doctors', {
        params: { paged: 'true', limit: 1, id: 'd1' },
      });
    });

    it('makes another location primary with only the PUT', async () => {
      renderPage('/locations/d1');
      const make = await screen.findByRole('button', {
        name: 'Make Second Clinic the primary location',
      });
      const before = gets('doctors/d1/locations/all');
      fireEvent.click(make);
      // Now the first location can be made primary, and the second cannot be deleted.
      expect(
        await screen.findByRole('button', { name: 'Make Main Clinic the primary location' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Delete Second Clinic' })).toBeDisabled();
      expect(api.put).toHaveBeenCalledTimes(1);
      expect(gets('doctors/d1/locations/all')).toBe(before);
    });

    it('takes a deleted location out with only the DELETE', async () => {
      renderPage('/locations/d1');
      fireEvent.click(await screen.findByRole('button', { name: 'Delete Second Clinic' }));
      const before = gets('doctors/d1/locations/all');
      fireEvent.click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete Location' }),
      );
      await waitFor(() => expect(screen.queryByText('Second Clinic')).toBeNull());
      expect(gets('doctors/d1/locations/all')).toBe(before);
    });

    it('shows an edited location from the answer to its PUT', async () => {
      vi.mocked(api.put).mockResolvedValue({
        data: { ...locations[1], location_name: 'East Clinic' },
      });
      renderPage('/locations/d1');
      fireEvent.click(await screen.findByRole('button', { name: 'Edit Second Clinic' }));
      fireEvent.change(await screen.findByDisplayValue('Second Clinic'), {
        target: { value: 'East Clinic' },
      });
      const before = gets('doctors/d1/locations/all');
      fireEvent.click(screen.getByRole('button', { name: /Save Changes/ }));
      expect((await screen.findAllByText('East Clinic')).length).toBeGreaterThan(0);
      expect(screen.queryByText('Second Clinic')).toBeNull();
      expect(gets('doctors/d1/locations/all')).toBe(before);
    });
  });
});
