import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LabProfilePage from '../pages/client/LabProfilePage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as any).get = vi.fn();
  (fn as any).put = vi.fn();
  (fn as any).post = vi.fn();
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
  {
    id: 'c',
    name: 'Lipid Profile',
    category: 'Biochemistry',
    price: 0,
    status: 'ACTIVE',
    created_at: '2026-11-03T10:00:00.000Z',
  },
];

const rowNames = () =>
  within(screen.getByRole('table', { name: 'Listed services' }))
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[0]!.textContent);

describe('client LabProfilePage services tab', () => {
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
    await screen.findByRole('table', { name: 'Listed services' });
  };

  it('shows summary tiles and a sorted table', async () => {
    await openTab();
    const summary = screen.getByRole('list', { name: 'Catalog summary' });
    expect(within(summary).getAllByRole('listitem')).toHaveLength(4);
    expect(within(summary).getByText('₹825.00')).toBeTruthy();
    expect(rowNames()[0]).toContain('Abdomen Scan');
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'price-desc' } });
    expect(rowNames()[0]).toContain('Abdomen Scan');
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'price-asc' } });
    expect(rowNames()[0]).toContain('Lipid Profile');
  });

  it('filters by status, category and search, and resets', async () => {
    await openTab();
    fireEvent.click(screen.getByRole('tab', { name: /^Inactive/ }));
    expect(rowNames()).toHaveLength(1);
    fireEvent.click(screen.getByRole('tab', { name: /^All/ }));
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Hematology' } });
    expect(rowNames()).toEqual([expect.stringContaining('Complete Blood Count')]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove category filter Hematology' }));
    fireEvent.change(screen.getByLabelText('Search services'), { target: { value: 'zzz' } });
    expect(await screen.findByText('No services found')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Clear filters/ }));
    await waitFor(() => expect(rowNames()).toHaveLength(3));
  });
});
