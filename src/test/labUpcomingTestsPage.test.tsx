import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LabUpcomingTestsPage from '../pages/client/LabUpcomingTestsPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

/** The value a stat card shows, found by its label. */
const statValue = (summary: HTMLElement, label: string) =>
  within(within(summary).getByText(label).closest('li') as HTMLElement).getByText(/^([0-9]+|—)$/)
    .textContent;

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

  it('shows six stat cards, with the overdue tests and those of the next 7 days', async () => {
    // Only Date is faked, so the screen still updates. Asha is due 20 Dec, Ravi 21 Dec.
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-21T06:00:00.000Z'));
      renderWithProviders(<LabUpcomingTestsPage />);
      await screen.findByText('Asha Kumar');
      const summary = screen.getByRole('list', { name: 'Upcoming tests summary' });
      expect(within(summary).getAllByRole('listitem')).toHaveLength(6);
      expect(statValue(summary, 'Overdue')).toBe('1');
      expect(statValue(summary, 'Scheduled today')).toBe('1');
      expect(statValue(summary, 'Next 7 days')).toBe('0');
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts the tests scheduled in the next 7 days, not today or later', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-15T06:00:00.000Z'));
      renderWithProviders(<LabUpcomingTestsPage />);
      await screen.findByText('Asha Kumar');
      const summary = screen.getByRole('list', { name: 'Upcoming tests summary' });
      expect(statValue(summary, 'Next 7 days')).toBe('2');
      expect(statValue(summary, 'Overdue')).toBe('0');
    } finally {
      vi.useRealTimers();
    }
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

  it('uploads the report from the common form drawer', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    renderWithProviders(<LabUpcomingTestsPage />);
    await screen.findByText('Asha Kumar');
    await userEvent.click(screen.getByRole('button', { name: 'Upload report for Asha Kumar' }));

    const drawer = (await screen.findByText('Upload Test Report')).closest('.ui-form-drawer');
    expect(drawer).not.toBeNull();
    const form = within(drawer as HTMLElement);
    expect(form.getByText('Doctor prescribed test')).toBeInTheDocument();
    expect(form.getByText('Lipid Profile')).toBeInTheDocument();
    const submit = form.getByRole('button', { name: 'Upload Report' });
    expect(submit).toBeDisabled();

    const file = new File(['%PDF'], 'lipid.pdf', { type: 'application/pdf' });
    await userEvent.upload(form.getByLabelText(/Report document/), file);
    expect(form.getByText('lipid.pdf')).toBeInTheDocument();
    await userEvent.click(submit);

    await vi.waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    const [url, body] = vi.mocked(api.post).mock.calls[0]!;
    expect(url).toBe('lab-portal/patients/PA_0001/reports');
    expect((body as FormData).get('file')).toBe(file);
    expect((body as FormData).get('testName')).toBe('Lipid Profile');
  });
});
