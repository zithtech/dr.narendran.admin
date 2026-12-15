import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type ExistingPatientListingItem, existingPatientsApi } from '../api/existingPatientsApi';
import ExistingPatientsPage from '../pages/ExistingPatientsPage';
import { existingPatientStats } from '../pages/patientStats';

vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canCreate: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
  }),
}));

vi.mock('../components/AddExistingPatientDrawer', () => ({ AddExistingPatientDrawer: () => null }));
vi.mock('../components/ExistingPatientDrawer', () => ({
  ExistingPatientDrawer: ({
    open,
    patientId,
    mode,
  }: {
    open: boolean;
    patientId: string;
    mode: string;
  }) => (open ? <div data-testid="record">{`${patientId}:${mode}`}</div> : null),
}));

function row(
  i: number,
  over: Partial<ExistingPatientListingItem> = {},
): ExistingPatientListingItem {
  return {
    id: `id-${i}`,
    patient_id: `PAT${i}`,
    name: `Person ${i}`,
    phone: null,
    email: null,
    date_of_birth: null,
    gender: 'Female',
    blood_group: null,
    address: null,
    address_line_1: null,
    address_line_2: null,
    city: null,
    state: null,
    pincode: null,
    total_previous_visits: 1,
    last_visit_date: '2026-01-05',
    status: 'ACTIVE',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...over,
  };
}

const ROWS = Array.from({ length: 120 }, (_, i) => row(i));

describe('ExistingPatientsPage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(existingPatientsApi, 'list').mockImplementation((params) => {
      // "menon" stands for a doctor's name: only the API can find it.
      const all = params?.search === 'menon' ? [row(7)] : params?.search ? [] : ROWS;
      const page = params?.page ?? 1;
      return Promise.resolve({
        items: all.slice((page - 1) * 100, page * 100),
        total: all.length,
        page,
        limit: 100,
        totalPages: Math.ceil(all.length / 100) || 1,
      });
    });
    render(
      <App>
        <ExistingPatientsPage />
      </App>,
    );
  });

  it('loads every page of the list', async () => {
    await screen.findByRole('button', { name: 'Person 0' });
    expect(document.body).toHaveTextContent('of 120 existing patients');
  });

  it('shows the figures of the whole list', async () => {
    await screen.findByRole('button', { name: 'Person 0' });
    const summary = screen.getByRole('list', { name: 'Existing patient summary' });
    expect(within(summary).getAllByRole('listitem')).toHaveLength(6);
    expect(within(summary).getByText('Total existing patients').parentElement).toHaveTextContent(
      '120',
    );
  });

  it('finds patients by the doctor of a past visit', async () => {
    await screen.findByRole('button', { name: 'Person 0' });
    fireEvent.change(screen.getByPlaceholderText('Search name, phone, doctor…'), {
      target: { value: 'menon' },
    });
    expect(await screen.findByRole('button', { name: 'Person 7' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Person 0' })).not.toBeInTheDocument();
  });

  it('opens the record from the name and the editor from the edit button', async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Person 3' }));
    expect(screen.getByTestId('record')).toHaveTextContent('id-3:view');

    const tableRow = screen.getByRole('button', { name: 'Person 4' }).closest('tr');
    if (!tableRow) throw new Error('row not found');
    fireEvent.click(within(tableRow).getByRole('button', { name: /^Edit/ }));
    await waitFor(() => expect(screen.getByTestId('record')).toHaveTextContent('id-4:edit'));
  });
});

describe('existingPatientStats', () => {
  const NOW = new Date(2026, 11, 15, 12);
  const figures = (rows: ExistingPatientListingItem[]) =>
    Object.fromEntries(existingPatientStats(rows, NOW).map((s) => [s.id, [s.value, s.note]]));

  it('counts patients, visits and missing details', () => {
    const result = figures([
      row(1, {
        created_at: '2026-12-10T10:00:00Z',
        last_visit_date: '2026-12-01',
        total_previous_visits: 4,
        phone: '9876543210',
        email: 'a@example.com',
        date_of_birth: '1990-01-01',
        blood_group: 'O+',
      }),
      row(2, { created_at: '2026-11-10T10:00:00Z', last_visit_date: '2025-12-05' }),
      row(3, { status: 'INACTIVE', total_previous_visits: 0, last_visit_date: null }),
    ]);
    expect(result).toMatchObject({
      total: [3, '1 without a visit'],
      active: [2, '1 inactive'],
      new: [1, '1 last month'],
      visits: [5, '1.7 per patient'],
      visited: [1, 'Patients last seen this month'],
    });
    expect(result.incomplete?.[0]).toBe(2);
  });

  it('copes with an empty list', () => {
    expect(figures([]).visits).toEqual([0, '0 per patient']);
  });
});
