import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LabProfilePage from '../pages/client/LabProfilePage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  Object.assign(fn, { get: vi.fn(), put: vi.fn(), post: vi.fn() });
  return { default: fn };
});

const services = [
  {
    id: 'a',
    name: 'Complete Blood Count',
    service_code: 'CBC-1',
    category: 'Hematology',
    sample_type: 'Whole Blood',
    price: 450,
    status: 'ACTIVE',
    created_at: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'b',
    name: 'Abdomen Scan',
    category: null,
    price: '1200',
    status: 'INACTIVE',
    created_at: '2026-11-05T10:00:00.000Z',
  },
];

describe('client LabProfilePage, Services & Catalog tab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve({
        data: url === 'lab-portal/services' ? services : { id: 'lab', name: 'City Center Lab' },
      }),
    );
  });

  const openTab = async () => {
    renderWithProviders(<LabProfilePage />);
    fireEvent.click(await screen.findByRole('tab', { name: /Services & Catalog/ }));
    await waitFor(() =>
      expect(screen.getAllByText('Complete Blood Count').length).toBeGreaterThan(0),
    );
  };

  it('uses the shared list of the Web App: title row, summary strip, tabs, search', async () => {
    await openTab();
    expect(api.get).toHaveBeenCalledWith('lab-portal/services');
    expect(screen.getByRole('heading', { name: /Listed Laboratory Services/ })).toBeTruthy();
    const summary = screen.getByRole('list', { name: 'Listed services summary' });
    expect(within(summary).getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getAllByText('₹1,200.00').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /^Inactive/ }));
    await waitFor(() => expect(screen.queryAllByText('Complete Blood Count')).toHaveLength(0));
    fireEvent.click(screen.getByRole('button', { name: /^All Services/ }));

    const search = screen.getAllByPlaceholderText(/Search tests by name/)[0]!;
    fireEvent.change(search, { target: { value: 'cbc' } });
    await waitFor(() => expect(screen.queryAllByText('Abdomen Scan')).toHaveLength(0));
  });

  it('opens the service details drawer from a row, and links to the catalog', async () => {
    await openTab();
    fireEvent.click(screen.getAllByText('Abdomen Scan')[0]!);
    // The Web App's view drawer, as on Client Portals.
    expect(await screen.findByRole('dialog')).toHaveClass('profile-drawer');
    expect(screen.getAllByRole('button', { name: /Edit Services in Catalog/ }).length).toBe(1);
  });
});
