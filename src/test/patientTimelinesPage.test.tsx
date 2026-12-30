import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { patientTimelinesApi } from '../features/timelines/services/patientTimelinesApi';
import type { AdminPatientListItem } from '../features/timelines/types/patientTimelines';
import PatientTimelinesPage from '../pages/PatientTimelinesPage';

vi.mock('../features/timelines/services/patientTimelinesApi', () => ({
  // No getCounts: an older backend, whose figures are counted one by one.
  patientTimelinesApi: { getPatients: vi.fn(), getCounts: undefined as unknown },
}));
vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canView: () => true,
    canCreate: () => false,
    canUpdate: () => false,
    canDelete: () => false,
  }),
}));

const patient: AdminPatientListItem = {
  id: 'p1',
  user_account_id: null,
  hospital_id: 'h1',
  branch_id: null,
  address: null,
  patient_code: 'PA_039',
  patient_id: 'PA_039',
  name: 'Demo Patient',
  phone: '9000010',
  email: null,
  hospital_name: 'Demo Hospital',
  branch_name: null,
  date_of_birth: '1984-03-02',
  gender: 'FEMALE',
  status: 'ACTIVE',
  blood_group: 'O+',
  profile_image_url: null,
  created_at: '2026-01-05T00:00:00Z',
  updated_at: '2026-01-05T00:00:00Z',
};

const getPatients = vi.mocked(patientTimelinesApi.getPatients);
/** Requests for the list itself; the one-row requests are the counts. */
const listCalls = () => getPatients.mock.calls.map(([p]) => p).filter((p) => p?.limit !== 1);

const renderPage = () =>
  render(
    <AntApp>
      <MemoryRouter initialEntries={['/patient-timelines']}>
        <Routes>
          <Route path="/patient-timelines" element={<PatientTimelinesPage />} />
          <Route path="/patient-timelines/:id" element={<p>Timeline detail</p>} />
        </Routes>
      </MemoryRouter>
    </AntApp>,
  );

describe('PatientTimelinesPage', () => {
  beforeEach(() => {
    getPatients.mockReset();
    getPatients.mockImplementation((p = {}) => {
      const total = p.status ? 30 : p.gender === 'MALE' ? 10 : p.gender ? 15 : 40;
      return Promise.resolve({
        status: 'success',
        data: [patient],
        pagination: { page: 1, limit: p.limit ?? 10, totalCount: total, totalPages: 2 },
      });
    });
  });

  it('shows the summary cards, and opens the timeline from the row button', async () => {
    renderPage();
    const summary = await screen.findByRole('list', { name: 'Patient timeline summary' });
    await waitFor(() => {
      expect(summary).toHaveTextContent('Total patients40');
    });
    expect(within(summary).getByText('10 inactive')).toBeInTheDocument();
    expect(within(summary).getByText('25% of patients')).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: 'View timeline for Demo Patient' }));
    expect(await screen.findByText('Timeline detail')).toBeInTheDocument();
  });

  it('has one View button per row, which opens the timeline and not a drawer', async () => {
    renderPage();
    const button = await screen.findByRole('button', { name: 'View timeline for Demo Patient' });
    expect(screen.queryByTitle('View')).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(await screen.findByText('Timeline detail')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('searches on the server without counting again', async () => {
    renderPage();
    await screen.findByRole('button', { name: 'Demo Patient' });
    await waitFor(() => {
      expect(getPatients.mock.calls.length - listCalls().length).toBe(8);
    });

    fireEvent.change(screen.getByPlaceholderText('Search name, code, phone…'), {
      target: { value: 'PA_039' },
    });
    await waitFor(() => {
      expect(listCalls().at(-1)).toMatchObject({ search: 'PA_039', page: 1 });
    });
    expect(getPatients.mock.calls.length - listCalls().length).toBe(8);
  });

  it('shows a View icon on the patient card in Cards view and opens the view drawer', async () => {
    renderPage();
    expect(await screen.findByRole('button', { name: 'Demo Patient' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cards' }));
    const card = await screen.findByTestId('patient-card-p1');
    fireEvent.click(within(card).getByRole('button', { name: 'View Demo Patient' }));

    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveClass('profile-drawer');
    expect(within(drawer).getByText('Demo Patient')).toBeInTheDocument();
  });

  // BUG-0288: the figures come in one request, not one per figure.
  it('loads every figure in one request when the backend has it', async () => {
    const getCounts = vi.fn().mockResolvedValue({
      total: 40,
      active: 30,
      male: 10,
      female: 15,
      other: 15,
      month: 2,
      lastMonth: 1,
      week: 1,
    });
    Object.assign(patientTimelinesApi, { getCounts });
    try {
      renderPage();
      const summary = await screen.findByRole('list', { name: 'Patient timeline summary' });
      await waitFor(() => expect(summary).toHaveTextContent('Total patients40'));
      expect(within(summary).getByText('10 inactive')).toBeInTheDocument();
      expect(getCounts).toHaveBeenCalledTimes(1);
      expect(getCounts.mock.calls[0]![0]).toMatchObject({ monthFrom: expect.any(String) });
      // Only the list itself: no one-row requests for the figures.
      expect(getPatients.mock.calls.length).toBe(listCalls().length);
    } finally {
      Object.assign(patientTimelinesApi, { getCounts: undefined });
    }
  });
});
