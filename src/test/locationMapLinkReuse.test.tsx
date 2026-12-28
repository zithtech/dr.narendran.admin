import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LocationManagementPage } from '../features/locations/pages/LocationManagementPage';
import api from '../utils/api';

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

const LINK = 'https://maps.google.com/?q=puducherry';
const doctors = [{ id: 'd1', name: 'Demo One', status: 'ACTIVE', locations_count: 1 }];
const base = { doctor_id: 'd1', address: 'Demo Street', status: 'Active' };

const renderPage = () =>
  render(
    <AntApp>
      <MemoryRouter initialEntries={['/locations/d1']}>
        <Routes>
          <Route path="/locations/:doctorId" element={<LocationManagementPage />} />
        </Routes>
      </MemoryRouter>
    </AntApp>,
  );

const serve = (locations: object[]) =>
  vi
    .mocked(api.get)
    .mockImplementation((url: string) =>
      Promise.resolve({ data: url === 'doctors' ? doctors : locations }),
    );

const openAdd = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Add Location' }));
  const drawer = await screen.findByRole('dialog');
  fireEvent.change(within(drawer).getByPlaceholderText('Enter location or chamber name...'), {
    target: { value: 'Second Clinic' },
  });
  return drawer;
};

describe('Location map link: reuse an existing one or add a new one', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(api.post).mockImplementation((_url: string, body: unknown) =>
      Promise.resolve({ data: { ...base, id: 'l2', is_primary: false, ...(body as object) } }),
    );
  });

  it("saves a new location with the doctor's existing map link", async () => {
    serve([{ ...base, id: 'l1', location_name: 'Puducherry', map_link: LINK, is_primary: true }]);
    renderPage();
    const drawer = await openAdd();

    fireEvent.click(within(drawer).getByRole('radio', { name: 'Use Existing Map Link' }));
    const choice = within(drawer).getByRole('radio', { name: new RegExp(`Puducherry`) });
    expect(choice).toHaveAttribute('aria-checked', 'true');
    expect(within(drawer).getByText(LINK)).toBeInTheDocument();
    expect(
      within(drawer).queryByPlaceholderText('https://maps.google.com/...'),
    ).not.toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Add Location' }));
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        'doctors/d1/locations',
        expect.objectContaining({ location_name: 'Second Clinic', map_link: LINK }),
      );
    });
  });

  it('saves a new location with a newly pasted map link', async () => {
    serve([{ ...base, id: 'l1', location_name: 'Puducherry', map_link: LINK, is_primary: true }]);
    renderPage();
    const drawer = await openAdd();

    expect(within(drawer).getByRole('radio', { name: 'Add New Map Link' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    fireEvent.change(within(drawer).getByRole('textbox', { name: 'New Google Maps URL' }), {
      target: { value: 'https://maps.google.com/?q=karaikal' },
    });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Add Location' }));
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        'doctors/d1/locations',
        expect.objectContaining({ map_link: 'https://maps.google.com/?q=karaikal' }),
      );
    });
  });

  it('shows only the plain map link field when no other location has a link', async () => {
    serve([{ ...base, id: 'l1', location_name: 'Puducherry', map_link: null, is_primary: true }]);
    renderPage();
    const drawer = await openAdd();

    expect(
      within(drawer).queryByRole('radio', { name: 'Use Existing Map Link' }),
    ).not.toBeInTheDocument();
    expect(within(drawer).getByPlaceholderText('https://maps.google.com/...')).toBeInTheDocument();
  });
});
