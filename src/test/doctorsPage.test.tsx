import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Doctor } from '../components/DoctorModal';
import Doctors from '../pages/Doctors';
import api from '../utils/api';
import { withPaging } from './paged';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as any).get = vi.fn();
  (fn as any).post = vi.fn();
  (fn as any).put = vi.fn();
  (fn as any).delete = vi.fn();
  return { default: fn };
});

const mockDoctor: Doctor = {
  id: 'doc-001',
  name: 'Dr. Ramesh Kumar',
  hospital_id: 'hosp-1',
  hospital_name: 'Apollo Hospitals',
  branch_id: 'branch-1',
  branch_name: 'Greams Road Branch',
  user_account_id: null,
  phone: '+91 9876543210',
  email: 'ramesh@apollo.com',
  specialization: 'Cardiology',
  status: 'ACTIVE',
  qualification: 'MBBS, MD',
  medical_registration_number: 'TN-MED-12345',
  years_of_experience: 12,
  created_at: '2026-11-01T10:00:00.000Z',
  updated_at: '2026-11-02T10:00:00.000Z',
};

describe('Doctors Page Actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders schedule icon with no text, edit icon, and delete icon in actions', async () => {
    vi.mocked(api.get).mockImplementation(withPaging(() => Promise.resolve({ data: [mockDoctor] })));

    renderWithProviders(<Doctors />);

    await waitFor(() => {
      expect(screen.getByText('Dr. Ramesh Kumar')).toBeInTheDocument();
    });

    // Schedule button: icon-only (title/aria-label "Schedule", textContent is empty)
    const scheduleBtn = screen.getByRole('button', { name: /Schedule Dr. Ramesh Kumar/i });
    expect(scheduleBtn).toBeInTheDocument();
    expect(scheduleBtn.textContent?.trim()).toBe('');

    // Slots button: icon-only (title/aria-label "Slots for ...", textContent is empty)
    const slotsBtn = screen.getByRole('button', { name: /Slots for Dr. Ramesh Kumar/i });
    expect(slotsBtn).toBeInTheDocument();
    expect(slotsBtn.textContent?.trim()).toBe('');

    // Edit button
    const editBtn = screen.getByRole('button', { name: /Edit Dr. Ramesh Kumar/i });
    expect(editBtn).toBeInTheDocument();
    expect(editBtn.textContent?.trim()).toBe('');

    // Delete button
    const deleteBtn = screen.getByRole('button', { name: /Delete Dr. Ramesh Kumar/i });
    expect(deleteBtn).toBeInTheDocument();
    expect(deleteBtn.textContent?.trim()).toBe('');
  });

  it('shows the summary cards and one combined column for name and code, and for contact', async () => {
    const doctors = [
      { ...mockDoctor, doctor_code: 'DOC_001' },
      { ...mockDoctor, id: 'doc-002', name: 'Dr. Second', status: 'INACTIVE', user_account_id: 'u1' },
    ];
    vi.mocked(api.get).mockImplementation(withPaging((url: string) =>
      Promise.resolve({
        data:
          url === 'doctors'
            ? doctors
            : url.startsWith('onboarding-emails')
              ? [
                  { entityId: 'doc-001', status: 'SENT' },
                  { entityId: 'doc-002', status: 'FAILED' },
                ]
              : [],
      }), { doctors: { stats: { hospitals: 1, withAccount: 1 } } }));

    renderWithProviders(<Doctors />);

    const summary = await screen.findByRole('list', { name: 'Doctor summary' });
    await waitFor(() => {
      expect(
        within(summary)
          .getAllByRole('listitem')
          .map((li) => li.textContent),
      ).toEqual([
        'Total doctors21 hospital',
        'Active doctors11 inactive',
        expect.stringMatching(/^New this month/),
        'Emails sent10 without an email',
        'Emails pending11 failed',
        'No app login11 with an account',
      ]);
    });

    expect(screen.getByRole('button', { name: 'Copy doctor code DOC_001' })).toBeInTheDocument();
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers.filter((h) => h === 'Hospital & branch')).toHaveLength(1);
    expect(headers).toEqual(expect.arrayContaining(['Doctor', 'Contact', 'Specialization']));
  });
});
