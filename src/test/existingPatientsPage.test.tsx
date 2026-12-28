import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ExistingPatientListingItem } from '../api/existingPatientsApi';
import ExistingPatientsPage from '../pages/ExistingPatientsPage';
import { existingPatientStats } from '../pages/patientStats';
import api from '../utils/api';
import { figures, withPaging } from './paged';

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
const FOUND = [{ ...row(7), visit_doctor: 'Dr. Menon' }];

describe('ExistingPatientsPage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(api, 'get').mockImplementation(
      withPaging((_url, config) =>
        // "menon" stands for a doctor's name: only the API can find it.
        Promise.resolve({ data: config?.params?.search === 'menon' ? FOUND : ROWS }),
      ),
    );
    render(
      <App>
        <ExistingPatientsPage />
      </App>,
    );
  });

  it('shows one page of the whole list', async () => {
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
    await waitFor(
      () => expect(screen.queryByRole('button', { name: 'Person 0' })).not.toBeInTheDocument(),
      { timeout: 4000 },
    );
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
  const values = (...list: Parameters<typeof figures>) =>
    Object.fromEntries(
      existingPatientStats(figures(...list), NOW).map((s) => [s.id, [s.value, s.note]]),
    );

  it('counts patients, visits and missing details', () => {
    const result = values(
      3,
      { status: { ACTIVE: 2, INACTIVE: 1 }, added: { '2026-12': 1, '2026-11': 1, '2026-01': 1 } },
      { visits: 5, withoutVisits: 1, visitedThisMonth: 1, incomplete: 2 },
    );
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
    expect(values(0).visits).toEqual([0, '0 per patient']);
  });
});
