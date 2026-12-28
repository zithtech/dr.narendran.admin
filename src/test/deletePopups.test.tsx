import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiClient } from '@/shared/api/client';

import AllianceSettingsDrawer from '../components/AllianceSettingsDrawer';
import { MasterDashboard } from '../features/master/pages/MasterDashboard';
import AllianceDoctorsPage from '../pages/AllianceDoctorsPage';
import api from '../utils/api';
import { pagedAnswer } from './paged';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('@/shared/api/client', async (original) => ({
  ...(await original<object>()),
  apiClient: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('../utils/authToken', async (original) => ({
  ...(await original<object>()),
  getUsableToken: () => 'token',
}));

const popup = (name: string) => screen.getByRole('dialog', { name });

describe('delete popups outside the lists', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.delete).mockResolvedValue({ data: {} });
    vi.mocked(apiClient.delete).mockResolvedValue({ data: {} });
  });

  it('asks before deleting an alliance category; Esc closes only the popup', async () => {
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve({
        data: {
          data: url.endsWith('categories')
            ? [{ id: 'cat-1', name: 'Cardiology', status: 'ACTIVE', created_at: '2026-11-01' }]
            : [],
        },
      }),
    );
    const onClose = vi.fn();
    renderWithProviders(<AllianceSettingsDrawer isOpen onClose={onClose} />);

    fireEvent.click(await screen.findByTitle('Delete Category'));
    expect(popup('Delete category?')).toHaveTextContent('Cardiology will be permanently removed.');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Delete category?' })).toBeNull(),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTitle('Delete Category'));
    fireEvent.click(within(popup('Delete category?')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('alliances/categories/cat-1'));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Delete category?' })).toBeNull(),
    );
  });

  it('asks before deleting an alliance doctor from the view drawer', async () => {
    const doctors = [
      { id: 'ad-1', name: 'Dr. Ramesh', status: 'ACTIVE', created_at: '2026-11-01T10:00:00Z' },
    ];
    vi.mocked(api.get).mockImplementation((url, config) =>
      Promise.resolve({
        data: url.includes('alliances/doctors')
          ? pagedAnswer(doctors, (config?.params ?? {}) as Record<string, unknown>)
          : { data: [] },
      }),
    );
    renderWithProviders(<AllianceDoctorsPage />);

    fireEvent.click((await screen.findAllByText('Dr. Ramesh'))[0]!);
    const drawer = document.querySelector<HTMLElement>('.ui-drawer')!;
    const openPopup = () =>
      fireEvent.click(within(drawer).getByRole('button', { name: /Delete/ }));

    openPopup();
    fireEvent.click(
      within(popup('Delete alliance doctor?')).getByRole('button', { name: 'Cancel' }),
    );
    expect(screen.queryByRole('dialog', { name: 'Delete alliance doctor?' })).toBeNull();
    expect(document.querySelector('.ui-drawer')).not.toBeNull();
    expect(api.delete).not.toHaveBeenCalled();

    openPopup();
    fireEvent.click(
      within(popup('Delete alliance doctor?')).getByRole('button', { name: 'Delete' }),
    );
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('alliances/doctors/ad-1'));
    await waitFor(() => expect(document.querySelector('.ui-drawer')).toBeNull());
  });

  it('warns that deleting a hospital also deletes its database', async () => {
    const tenant = { id: 't-1', tenant_name: 'City Care', database_name: 'hms_city', status: 'ACTIVE' };
    vi.mocked(apiClient.get).mockResolvedValue({ data: [tenant] });
    renderWithProviders(<MasterDashboard />);

    await screen.findAllByText('City Care');
    fireEvent.click(document.querySelector('.anticon-delete')!.closest('button')!);
    expect(popup('Delete hospital?')).toHaveTextContent('"hms_city" database');
    expect(apiClient.delete).not.toHaveBeenCalled();
    fireEvent.click(within(popup('Delete hospital?')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(apiClient.delete).toHaveBeenCalledWith('/master/tenants/t-1'));
  });
});
