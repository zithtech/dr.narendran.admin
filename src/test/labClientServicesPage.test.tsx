import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LabServicesPage from '../pages/client/LabServicesPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as any).get = vi.fn();
  (fn as any).post = vi.fn();
  (fn as any).put = vi.fn();
  (fn as any).delete = vi.fn();
  return { default: fn };
});

const rows = [
  {
    id: 'a',
    name: 'Complete Blood Count',
    service_code: 'CBC-1',
    category: 'Hematology',
    sample_type: 'Serum',
    price: 450,
    status: 'ACTIVE',
    created_at: '2026-11-01T10:00:00.000Z',
    description: 'Fasting not needed',
  },
  {
    id: 'b',
    name: 'Lipid Profile',
    service_code: null,
    category: null,
    sample_type: null,
    price: 0,
    status: 'INACTIVE',
    created_at: '2026-11-05T10:00:00.000Z',
  },
];

describe('client LabServicesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: rows });
    vi.mocked(api.delete).mockResolvedValue({ data: {} });
    vi.mocked(api.post).mockResolvedValue({ data: {} });
  });

  it('uses the same workspace layout as Upcoming Tests and Reports, with 6 stat cards', async () => {
    renderWithProviders(<LabServicesPage />);
    await waitFor(() =>
      expect(screen.getAllByText('Complete Blood Count').length).toBeGreaterThan(0),
    );
    expect(api.get).toHaveBeenCalledWith('lab-portal/services');
    expect(screen.getByRole('heading', { name: /Services & Tests/ })).toBeTruthy();
    expect(screen.getByText('Lab Catalog')).toBeTruthy();
    const summary = screen.getByRole('list', { name: 'Lab service summary' });
    expect(within(summary).getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getAllByText('₹450.00').length).toBeGreaterThan(0);
  });

  it('filters, searches, deletes, creates', async () => {
    renderWithProviders(<LabServicesPage />);
    await waitFor(() =>
      expect(screen.getAllByText('Complete Blood Count').length).toBeGreaterThan(0),
    );
    // status tab
    fireEvent.click(screen.getByRole('button', { name: /^Inactive/ }));
    await waitFor(() => expect(screen.queryAllByText('Complete Blood Count').length).toBe(0));
    fireEvent.click(screen.getByRole('button', { name: /^All Services/ }));
    // search by description
    const search = screen.getAllByPlaceholderText(/Search test by name/)[0]!;
    fireEvent.change(search, { target: { value: 'fasting' } });
    await waitFor(() => expect(screen.queryAllByText('Lipid Profile').length).toBe(0));
    fireEvent.change(search, { target: { value: '' } });
    // delete
    const del = await screen.findAllByRole('button', { name: /Delete/ });
    fireEvent.click(del[0]!);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/disassociate/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: /Delete/ }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('lab-portal/services/a'));
    // create
    fireEvent.click(screen.getAllByRole('button', { name: /Add New Investigation/ })[0]!);
    const name = await screen.findByLabelText(/Diagnostic Service \/ Test Name/);
    fireEvent.change(name, { target: { value: 'Thyroid Panel' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Diagnostic Service/ }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        'lab-portal/services',
        expect.objectContaining({ name: 'Thyroid Panel', price: 0, status: 'ACTIVE' }),
      ),
    );
  });
});
