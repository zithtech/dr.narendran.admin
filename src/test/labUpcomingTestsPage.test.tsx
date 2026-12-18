import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LabUpcomingTestsPage from '../pages/client/LabUpcomingTestsPage';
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
    id: 'plt-1',
    patient_id: 'PA_0001',
    patient_name: 'Asha Kumar',
    patient_phone: '9876543210',
    doctor_name: 'Dr. Meena',
    doctor_specialization: 'Cardiology',
    test_name: 'Lipid Profile',
    test_category: 'Biochemistry',
    prescription_date: '2026-12-01',
    scheduled_date: '2026-12-20',
    status: 'Scheduled',
  },
  {
    id: 'plt-2',
    patient_id: 'PA_0002',
    patient_name: 'Ravi Shankar',
    doctor_name: 'Dr. Prakash',
    test_name: 'Complete Blood Count',
    prescription_date: '2026-12-02',
    scheduled_date: '2026-12-21',
    status: 'In Progress',
  },
  // Completed tests are not upcoming and must not be listed.
  {
    id: 'plt-3',
    patient_id: 'PA_0003',
    patient_name: 'Done Patient',
    doctor_name: 'Dr. Meena',
    test_name: 'Thyroid Panel',
    prescription_date: '2026-12-03',
    status: 'Completed',
  },
];

describe('Lab client Upcoming Tests page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(api.get).mockResolvedValue({ data: rows });
  });

  it('lists the upcoming tests in the DataView table with a stat strip', async () => {
    renderWithProviders(<LabUpcomingTestsPage />);

    expect(await screen.findByText('Asha Kumar')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('lab-portal/upcoming-tests');
    expect(screen.getByText('Ravi Shankar')).toBeInTheDocument();
    expect(screen.queryByText('Done Patient')).not.toBeInTheDocument();

    expect(screen.getByRole('heading', { name: /Upcoming Tests/ })).toBeInTheDocument();
    const summary = screen.getByRole('list', { name: 'Upcoming tests summary' });
    expect(within(summary).getByText('Total upcoming tests')).toBeInTheDocument();
  });

  it('filters by the status tab', async () => {
    renderWithProviders(<LabUpcomingTestsPage />);
    await screen.findByText('Asha Kumar');

    await userEvent.click(screen.getByRole('button', { name: /^In Progress/ }));
    expect(screen.queryByText('Asha Kumar')).not.toBeInTheDocument();
    expect(screen.getByText('Ravi Shankar')).toBeInTheDocument();
  });

  it('opens the upload report modal from the row action', async () => {
    renderWithProviders(<LabUpcomingTestsPage />);
    await screen.findByText('Asha Kumar');

    await userEvent.click(screen.getByRole('button', { name: 'Upload report for Asha Kumar' }));
    expect(await screen.findByText('Upload Test Report')).toBeInTheDocument();
  });
});
